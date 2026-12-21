/**
 * translate-row: fills new_applications.result_en / error_message_en.
 * Body {lookupId?}. Without lookupId it sweeps untranslated rows (cron).
 * Secrets: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 */
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk";
import { applyTranslations, collectStrings, hasHangul } from "../_shared/translate-core.ts";
import {
  buildTranslationRequest,
  parseTranslationResponse,
  TRANSLATION_SCHEMA,
} from "../_shared/translate-llm.ts";

const MAX_ATTEMPTS = 3;
const SWEEP_LIMIT = 10;
const CHUNK = 200;
const SCHEMA_TAG = "tipa-v1";

type Db = ReturnType<typeof createClient>;

interface Row {
  lookup_id: string;
  result: { raw?: unknown } | null;
  error_message: string | null;
  translation_attempts: number | null;
}

async function readMemory(db: Db, strings: string[]): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  for (let i = 0; i < strings.length; i += CHUNK) {
    const { data, error } = await db
      .from("translation_memory")
      .select("ko,en")
      .in("ko", strings.slice(i, i + CHUNK));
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
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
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
    const { data, error } = await db.from("translation_memory").select("ko,en").eq("source", "glossary");
    if (error) throw new Error(`glossary read: ${error.message}`);
    for (const r of (data ?? []) as { ko: string; en: string }[]) glossary[r.ko] = r.en;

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
        .or("translation_status.is.null,translation_status.neq.done")
        .or(`translation_attempts.is.null,translation_attempts.lt.${MAX_ATTEMPTS}`)
        .order("created_at", { ascending: true })
        .limit(SWEEP_LIMIT);
      if (error) return json({ ok: false, error: error.message });
      rows = (data ?? []) as Row[];
    }

    let done = 0;
    let failed = 0;
    for (const row of rows) {
      if ((await processRow(db, row)) === "done") done++;
      else failed++;
    }
    return json({ ok: true, processed: rows.length, done, failed });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});
