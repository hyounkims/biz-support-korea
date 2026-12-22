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

  describe("input-driven factors", () => {
    const yearsAgoYm = (months: number) => {
      const d = new Date();
      const t = d.getFullYear() * 12 + d.getMonth() - months;
      return `${Math.floor(t / 12)}${String((t % 12) + 1).padStart(2, "0")}`;
    };
    const top = (r: Record<string, any>) => r.shap_top3 as Array<Record<string, any>>;

    it("low credit score shows 신용점수 in top 3 with positive impact; high one does not raise risk", () => {
      const low = top(buildMockResult({ ...q, creditScore: 500 }, ID, "ko", table));
      const hit = low.find((s) => s.feature === "신용점수");
      expect(hit).toBeTruthy();
      expect(hit!.mean_shap_value).toBeGreaterThan(0);
      expect(hit!.risk_increasing_model_count).toBeGreaterThanOrEqual(4);
      const high = top(buildMockResult({ ...q, creditScore: 950 }, ID, "ko", table));
      for (const s of high.filter((x) => x.feature === "신용점수")) expect(s.mean_shap_value).toBeLessThan(0);
    });

    it("years in business derive from openedYm", () => {
      const r = buildMockResult(
        { ...q, bizAgeYears: undefined, openedYm: yearsAgoYm(27), creditScore: 700, salesManwon: 1000 },
        ID, "ko", table,
      ) as Record<string, any>;
      const cf = Object.values(r.opendata_CF).join("|");
      const y = (top(r).find((s) => s.feature === "업력")?.input_value_text ?? cf) as string;
      expect(y).toContain("2.3년");
      const en = buildMockResult(
        { ...q, bizAgeYears: undefined, openedYm: yearsAgoYm(27), salesManwon: 1000, creditScore: 700 },
        ID, "en", table,
      ) as Record<string, any>;
      expect(JSON.stringify(en)).toContain("2.3 yrs");
      expect(JSON.stringify(en.opendata_CF)).not.toContain("No data");
    });

    it("en output uses glossary names for fund type and industry", () => {
      const loud: MockTable = {
        ...table,
        cells: { ...table.cells, all: { ...mkCell(8), contrib: { ...contrib, 자금유형: 9, 업종: -8 } } },
      };
      const r = buildMockResult(
        { ...q, industryKey: "x", industryGroup: "zz", creditScore: 700, industryName: "한식 일반 음식점업" },
        ID, "en", loud,
      ) as Record<string, any>;
      const all = JSON.stringify(r);
      expect(all).toContain("Innovation Growth Fund (working capital)");
      expect(all).not.toContain("Selected fund type");
      expect(all).toContain("General Korean restaurants");
      const u = buildMockResult(
        { ...q, industryKey: "x", industryGroup: "zz", fundType: "없는자금", industryName: "없는업종", creditScore: 700 },
        ID, "en", loud,
      ) as Record<string, any>;
      const shown = u.shap_top3.flatMap((x: any) => [x.input_value_text, x.narrative]);
      expect(shown.join("|")).toContain("Selected fund type");
      for (const t of shown) expect(t).not.toMatch(HANGUL);
    });

    it("counterfactual: worse known inputs get a target, missing ones ask for input", () => {
      const r = buildMockResult({ ...q, creditScore: 500, salesManwon: 1000, bizAgeYears: 1 }, ID, "en", table) as Record<string, any>;
      const cf = r.opendata_CF;
      expect(cf.factor_1_interpretation_ko).toBe("Points to improve");
      expect(cf.factor_1_explanation_ko).toMatch(/is about \d/);
      for (const n of [1, 2, 3]) expect(cf[`factor_${n}_explanation_ko`]).not.toMatch(/No data|정보 없음/);
      const miss = buildMockResult({ ...q, creditScore: null, salesManwon: 1000, bizAgeYears: 1 }, ID, "en", table) as Record<string, any>;
      const texts = [1, 2, 3].map((n) => miss.opendata_CF[`factor_${n}_explanation_ko`] as string);
      expect(texts.some((t) => t.startsWith("Enter your credit score"))).toBe(true);
      for (const t of texts) expect(t).not.toMatch(/from (Not provided|No data)/);
      const ko = buildMockResult({ ...q, creditScore: null }, ID, "ko", table) as Record<string, any>;
      expect(Object.values(ko.opendata_CF).join("|")).toContain("신용점수를 입력하면");
    });
  });
});
