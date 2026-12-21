import { describe, expect, it } from "vitest";
import { buildSeedSql, loadMergedGlossary, sqlLiteral } from "./build-glossary-seed.mts";

describe("build-glossary-seed", () => {
  it("escapes single quotes", () => {
    expect(sqlLiteral("O'Neil")).toBe("'O''Neil'");
  });

  it("builds an upsert", () => {
    const sql = buildSeedSql({ 임차: "Leased" });
    expect(sql).toContain("('임차', 'Leased', 'glossary')");
    expect(sql).toContain("on conflict (ko) do update");
  });

  it("chunks rows", () => {
    const d: Record<string, string> = {};
    for (let i = 0; i < 1200; i++) d[`k${i}`] = "v";
    expect(buildSeedSql(d).match(/insert into/g)).toHaveLength(3);
  });

  it("merged real glossary is complete and seeds every key", () => {
    const { dict } = loadMergedGlossary();
    const keys = Object.keys(dict);
    expect(keys.length).toBeGreaterThan(900);
    for (const k of keys) {
      expect(dict[k], k).toBeTruthy();
      expect(dict[k], k).not.toMatch(/[가-힣]/);
    }
    expect(buildSeedSql(dict).match(/, 'glossary'\)/g)).toHaveLength(keys.length);
  });
});
