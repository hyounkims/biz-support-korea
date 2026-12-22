import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("./0015_mock_queue.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("migration 0015", () => {
  it("adds mock columns idempotently", () => {
    for (const c of ["mock_result jsonb", "mock_result_en jsonb", "mock_ready_at timestamptz"]) {
      expect(sql).toContain(`add column if not exists ${c}`);
    }
  });
  it("defines mock_enqueue with advisory lock and greatest(now(), ...)", () => {
    expect(sql).toContain("create or replace function public.mock_enqueue(");
    expect(sql).toContain("p_lookup_id text");
    expect(sql).toContain("p_seconds int default 10");
    expect(sql).toContain("returns timestamptz");
    expect(sql).toContain("security definer");
    expect(sql).toContain("pg_advisory_xact_lock(hashtext('mock_queue'))");
    expect(sql).toMatch(/greatest\(\s*now\(\),/);
    expect(sql).toContain("make_interval(secs => p_seconds)");
  });
  it("revokes from public roles and grants service_role", () => {
    expect(sql).toContain(
      "revoke execute on function public.mock_enqueue(text, jsonb, jsonb, int) from public, anon, authenticated;");
    expect(sql).toContain(
      "grant execute on function public.mock_enqueue(text, jsonb, jsonb, int) to service_role;");
  });
  it("reset trigger keeps prefilled result_en and marks done", () => {
    expect(sql).toContain("create or replace function public.new_applications_translation_reset()");
    expect(sql).toContain("NEW.result_en is not null and NEW.result_en is distinct from OLD.result_en");
    expect(sql).toContain("NEW.translation_status := 'done';");
    expect(sql).toContain("NEW.translated_at := now();");
    expect(sql).toContain("NEW.translation_status := 'pending';");
    expect(sql).toContain("NEW.result_en := null;");
  });
});
