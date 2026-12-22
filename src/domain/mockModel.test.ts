import { describe, expect, it } from "vitest";
import { buildMockResult, mockProbability, pickCell } from "./mockModel";
import type { MockCell, MockTable } from "./mockModelTable";
import { mapTipaResult } from "../adapters/modelResult";
import type { ScoringRequest } from "./types";

const contrib = {
  신용점수: 6, 매출변동성: 3, 상환부담: 1, 업력: 2, 업종: -0.5, 자금유형: 0.2, 기존이력: -1, 씬파일러보정: 0.1,
};
const mkCell = (p50: number): MockCell => ({
  n: 100,
  pd: { p25: p50 - 1, p50, p75: p50 + 1 },
  pdByCredit: { low: p50 + 5, mid: p50, high: p50 - 3 },
  contrib,
  good: { creditScore: 820, sohoScore: 800, salesManwon: 50000, bizAgeYears: 8 },
});
const table: MockTable = {
  cutLo: 4,
  cutHi: 10,
  creditCuts: [600, 800],
  pdDeciles: [0, 1, 2, 3, 4, 5, 6, 8, 10, 15, 30],
  cells: {
    all: mkCell(5),
    "group:food": mkCell(6),
    "detail:56111": mkCell(7),
    "detailFund:56111|혁신성장촉진자금(운전)": mkCell(8),
  },
};
const q: ScoringRequest = {
  industryGroup: "food", bizAgeBand: "b", salesBand: "s", amountBand: "a",
  industryKey: "56111", fundType: "혁신성장촉진자금(운전)", industryName: "한식 음식점업",
  creditScore: 620, salesManwon: 12000, bizAgeYears: 3,
};
const HANGUL = /[\u3131-\u318e\uac00-\ud7a3]/;
const ID = "ABC123DEF456";

describe("pickCell", () => {
  it("falls down the ladder", () => {
    expect(pickCell(table, q).key).toBe("detailFund:56111|혁신성장촉진자금(운전)");
    expect(pickCell(table, { ...q, fundType: "x" }).key).toBe("detail:56111");
    expect(pickCell(table, { ...q, industryKey: "1", fundType: "x" }).key).toBe("group:food");
    expect(pickCell(table, { ...q, industryKey: undefined, industryGroup: "zz" }).key).toBe("all");
  });
});

describe("mockProbability", () => {
  it("uses credit tertile and stays in range", () => {
    const cell = table.cells.all;
    const lowQ = { ...q, creditScore: 500 };
    const p = mockProbability(table, cell, lowQ, ID);
    expect(p).toBeGreaterThan(0.1 * 0.94 - 0.0001);
    expect(p).toBeLessThan(0.1 * 1.06);
    for (let i = 0; i < 50; i++) {
      const v = mockProbability(table, cell, q, `id${i}`);
      expect(v).toBeGreaterThanOrEqual(0.001);
      expect(v).toBeLessThanOrEqual(0.99);
    }
  });
});

describe("buildMockResult", () => {
  it("is deterministic", () => {
    const a = buildMockResult(q, ID, "ko", table);
    const b = buildMockResult(q, ID, "ko", table);
    expect({ ...a, created_at: 0, completed_at: 0 }).toEqual({ ...b, created_at: 0, completed_at: 0 });
    expect(a.mock).toBe(true);
  });

  // test_band_boundaries
  it("test_band_boundaries", () => {
    const run = (p50: number) => {
      const t: MockTable = { ...table, cells: { all: { ...mkCell(p50), pdByCredit: null } } };
      const r = buildMockResult({ industryGroup: "zz", bizAgeBand: "", salesBand: "", amountBand: "" }, ID, "ko", t);
      return r.ensemble as { probability: number; risk_band: string; risk_label: string; service_color: string };
    };
    const lo = run(1);
    expect(lo.risk_band).toBe("good");
    expect(lo.service_color).toBe("GREEN");
    // 확률이 cutLo/100 바로 아래·정확히 cutHi/100 이상인 경계를 직접 만든다
    const justBelow = run(3.5);
    expect(justBelow.probability).toBeLessThan(0.04);
    expect(justBelow.risk_band).toBe("good");
    const mid = run(7);
    expect(mid.risk_band).toBe("caution");
    const hi = run(15);
    expect(hi.risk_band).toBe("risk");
    expect(hi.risk_label).toBe("위험");
    // 경계 자체: cutLo=cutHi=확률이 되도록 임계값을 확률에 맞춘다
    const base = run(7).probability * 100;
    const atHi = buildMockResult(
      { industryGroup: "zz", bizAgeBand: "", salesBand: "", amountBand: "" }, ID, "ko",
      { ...table, cutLo: base / 2, cutHi: base, cells: { all: { ...mkCell(7), pdByCredit: null } } },
    );
    // probability는 4자리 반올림이므로 band는 원 확률 기준 — 같거나 초과면 risk
    expect((atHi.ensemble as { risk_band: string }).risk_band).toBe("risk");
  });

  it("test_en_no_hangul_in_display", () => {
    const r = buildMockResult(q, ID, "en", table) as Record<string, any>;
    const shown: string[] = [r.message, r.explanation, r.disclaimer];
    for (const s of r.shap_top3) shown.push(s.factor_name, s.input_value_text, s.narrative);
    for (const [k, v] of Object.entries(r.opendata_CF)) {
      if (k.endsWith("_key")) continue;
      if (typeof v === "string") shown.push(v);
    }
    for (const s of shown) expect(s).not.toMatch(HANGUL);
    for (const m of r.models) expect(m.display_name).not.toMatch(HANGUL);
  });

  it("test_logic_fields_korean", () => {
    const r = buildMockResult(q, ID, "en", table) as Record<string, any>;
    expect(["양호", "주의", "위험"]).toContain(r.ensemble.risk_label);
    for (const s of r.shap_top3) {
      expect(s.feature).toMatch(HANGUL);
      expect(s.risk_increasing_model_count + s.risk_decreasing_model_count).toBe(5);
    }
    expect(r.opendata_CF.factor_1_key).toMatch(HANGUL);
    expect(r.models).toHaveLength(5);
  });

  for (const lang of ["ko", "en"] as const) {
    it(`round-trips through mapTipaResult (${lang})`, () => {
      const raw = buildMockResult(q, ID, lang, table);
      const m = mapTipaResult({ schema: "tipa-v1", raw } as never, { lookupId: ID, fallback: {} });
      expect(m).not.toBeNull();
      expect(m!.result.reasons.length).toBeGreaterThanOrEqual(1);
      expect(m!.result.counterfactual!.factors.length).toBeGreaterThanOrEqual(1);
      expect(m!.unknownBand).toBeNull();
    });
  }
});
