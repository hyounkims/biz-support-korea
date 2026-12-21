import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("./0013_translation_columns.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("migration 0013", () => {
  it("adds columns idempotently", () => {
    for (const c of ["result_en jsonb", "error_message_en text", "translation_status text",
      "translation_attempts int not null default 0", "translated_at timestamptz"]) {
      expect(sql).toMatch(new RegExp(`add column if not exists ${c}`));
    }
  });
  it("checks translation_status values", () => {
    expect(sql).toContain("translation_status in ('pending', 'done', 'error')");
  });
  it("creates translation_memory with RLS and source check", () => {
    expect(sql).toContain("create table if not exists public.translation_memory");
    expect(sql).toContain("source in ('glossary', 'llm')");
    expect(sql).toContain("alter table public.translation_memory enable row level security");
    expect(sql).not.toMatch(/create policy/i);
  });
  it("has both triggers", () => {
    expect(sql).toContain("create trigger new_applications_translation_reset");
    expect(sql).toMatch(/before update on public\.new_applications/);
    expect(sql).toContain("create trigger new_applications_translation_kick");
    expect(sql).toMatch(/after update on public\.new_applications/);
  });
  it("reset condition covers result and error_message only", () => {
    expect(sql).toContain("NEW.result is distinct from OLD.result");
    expect(sql).toContain("NEW.error_message is distinct from OLD.error_message");
    expect(sql).not.toMatch(/NEW\.decision is distinct/);
  });
  it("kick never fails the update", () => {
    expect(sql).toContain("exception when others then");
    expect(sql).toContain("OLD.translation_status is distinct from 'pending'");
  });
  it("kick function is security definer with revoked execute", () => {
    expect(sql).toMatch(/translation_kick\(\)\s+returns trigger\s+language plpgsql\s+security definer/);
    expect(sql).toContain("revoke execute on function public.new_applications_translation_kick()");
  });
  it("schedules translate-sweep after unscheduling", () => {
    expect(sql).toContain("cron.schedule(\n  'translate-sweep'");
    expect(sql.indexOf("cron.unschedule('translate-sweep')")).toBeLessThan(sql.indexOf("cron.schedule("));
  });
  it("dollar-quote delimiters are balanced and each function body is closed with $$", () => {
    expect(sql).not.toMatch(/\bas \$\s*$/m);
    const tags = sql.match(/\$\$/g) ?? [];
    expect(tags.length % 2).toBe(0);
    expect(sql.match(/\bas \$\$/g)?.length).toBe(2);
  });
  it("grants nothing to anon", () => {
    expect(sql).not.toMatch(/grant/i);
  });
});
