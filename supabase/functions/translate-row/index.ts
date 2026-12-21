/**
 * translate-row: fills new_applications.result_en / error_message_en.
 * Body {lookupId?}. Without lookupId it sweeps untranslated rows (cron).
 * Secrets: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 */
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk";
import { applyTranslations, chunkByUrlBudget, collectStrings, hasHangul } from "../_shared/translate-core.ts";
import {
  buildTranslationRequest,
  parseTranslationResponse,
  TRANSLATION_SCHEMA,
} from "../_shared/translate-llm.ts";

const MAX_ATTEMPTS = 3;
const SWEEP_LIMIT = 4;
const URL_BUDGET = 3000;
const PAGE = 1000;
const SCHEMA_TAG = "tipa-v1";

/** Supabase Edge Runtime global: keeps work running after the response is sent */
declare const EdgeRuntime: { waitUntil: (promise: Promise<unknown>) => void };

type Db = ReturnType<typeof createClient>;

interface Row {
  lookup_id: string;
  result: { raw?: unknown } | null;
  error_message: string | null;
  translation_attempts: number | null;
}

async function readMemory(db: Db, strings: string[]): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  // Oversize strings are skipped (treated as not found -> sent to Claude).
  const { chunks } = chunkByUrlBudget(strings, URL_BUDGET);
  for (const chunk of chunks) {
    const { data, error } = await db
      .from("translation_memory")
      .select("ko,en")
      .in("ko", chunk);
    if (error) throw new Error(`memory read: ${error.message}`);
    for (const r of (data ?? []) as { ko: string; en: string }[]) found[r.ko] = r.en;
  }
  return found;
}

async function callClaude(strings: string[], glossary: Record<string, string>): Promise<Record<string, string>> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY missing");
  const client = new Anthropic({ apiKey });
  const { system, userText } = buildTranslationRequest(strings, glossary);
  const response = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 16000,
    output_config: { effort: "low", format: { type: "json_schema", schema: TRANSLATION_SCHEMA } },
    system,
    messages: [{ role: "user", content: userText }],
  } as never) as unknown as {
    stop_reason: string | null;
    content: { type: string; text?: string }[];
  };
  if (response.stop_reason === "refusal") throw new Error("claude refused");
  if (response.stop_reason === "max_tokens") throw new Error("claude output truncated");
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  return parseTranslationResponse(text, strings);
}

async function translateRow(db: Db, row: Row): Promise<void> {
  const raw = row.result?.raw;
  const errMsg = row.error_message && hasHangul(row.error_message) ? row.error_message : null;
  const strings = [...new Set([...collectStrings(raw), ...(errMsg ? [errMsg] : [])])];

  const map = await readMemory(db, strings);
  const missing = strings.filter((s) => !(s in map));
  if (missing.length) {
    const glossary: Record<string, string> = {};
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from("translation_memory")
        .select("ko,en")
        .eq("source", "glossary")
        .order("ko", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`glossary read: ${error.message}`);
      const page = (data ?? []) as { ko: string; en: string }[];
      for (const r of page) glossary[r.ko] = r.en;
      if (page.length < PAGE) break;
    }

    const fresh = await callClaude(missing, glossary);
    const pairs = Object.entries(fresh).map(([ko, en]) => ({ ko, en, source: "llm" }));
    if (pairs.length) {
      const { error: insErr } = await db
        .from("translation_memory")
        .upsert(pairs, { onConflict: "ko", ignoreDuplicates: true });
      if (insErr) throw new Error(`memory write: ${insErr.message}`);
    }
    Object.assign(map, fresh);
  }

  const resultEn = row.result ? { schema: SCHEMA_TAG, raw: applyTranslations(raw, map) } : null;
  const { error } = await db
    .from("new_applications")
    .update({
      result_en: resultEn,
      error_message_en: row.error_message === null ? null : (map[row.error_message] ?? row.error_message),
      translation_status: "done",
      translated_at: new Date().toISOString(),
    })
    .eq("lookup_id", row.lookup_id);
  if (error) throw new Error(`row update: ${error.message}`);
}

async function processRow(db: Db, row: Row): Promise<"done" | "error"> {
  try {
    await translateRow(db, row);
    return "done";
  } catch (e) {
    console.error("translate-row failed", row.lookup_id, e instanceof Error ? e.message : e);
    await db
      .from("new_applications")
      .update({ translation_status: "error", translation_attempts: (row.translation_attempts ?? 0) + 1 })
      .eq("lookup_id", row.lookup_id);
    return "error";
  }
}

const COLS = "lookup_id,result,error_message,translation_attempts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return json({ ok: false, error: "supabase env missing" });
    const db = createClient(url, key);
    const sync = new URL(req.url).searchParams.get("sync") === "1";

    let lookupId: string | undefined;
    try {
      const body = await req.json();
      if (typeof body?.lookupId === "string") lookupId = body.lookupId;
    } catch { /* empty body = sweep */ }

    let rows: Row[];
    if (lookupId) {
      const { data, error } = await db.from("new_applications").select(COLS).eq("lookup_id", lookupId);
      if (error) return json({ ok: false, error: error.message });
      rows = (data ?? []) as Row[];
    } else {
      const { data, error } = await db
        .from("new_applications")
        .select(COLS)
        .in("status", ["done", "error"])
        // Skips 'pending' (in flight via the trigger kick) and 'done'. Known simplification:
        // a row left 'pending' by a crashed run is not recovered by the sweep.
        .or("translation_status.is.null,translation_status.eq.error")
        .or(`translation_attempts.is.null,translation_attempts.lt.${MAX_ATTEMPTS}`)
        .order("created_at", { ascending: true })
        .limit(SWEEP_LIMIT);
      if (error) return json({ ok: false, error: error.message });
      rows = (data ?? []) as Row[];
    }

    // Concurrent; processRow catches its own errors, allSettled is a backstop.
    const run = async (): Promise<{ done: number; failed: number }> => {
      const results = await Promise.allSettled(rows.map((row) => processRow(db, row)));
      let done = 0;
      let failed = 0;
      for (const r of results) {
        if (r.status === "fulfilled" && r.value === "done") done++;
        else failed++;
      }
      return { done, failed };
    };

    if (sync) {
      const { done, failed } = await run();
      return json({ ok: true, processed: rows.length, done, failed });
    }

    // Ack now: a Claude call takes ~36 s, longer than pg_net's 10 s timeout.
    EdgeRuntime.waitUntil(
      run().catch((e) => console.error("translate-row background failed", e instanceof Error ? e.message : e)),
    );
    return json({ accepted: true, mode: lookupId ? "row" : "sweep", rows: rows.length }, 202);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});
