import { afterEach, describe, expect, it } from "vitest";
import type { DetailStat, DimensionCompare, DimensionKey, MatchQuery } from "../domain/types";
import { setLang } from "../i18n/lang";
import { buildRecommendations, dimensionLabel, recommendationText } from "./detailStats";

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;

const stat = (mean: number, median: number) => ({
  n: 100, mean, median, p25: mean / 2, p75: mean * 2, min: 0, max: mean * 4, p5: mean / 4, p95: mean * 3,
});

const baseline: DetailStat = {
  level: "detailFund",
  n: 100,
  bizAgeYears: stat(3.2, 2.5),
  salesManwon: stat(20000, 15000),
  amountManwon: stat(5000, 4000),
  pdPct: { mean: 1, median: 1 },
} as DetailStat;

const query: MatchQuery = {
  industryGroup: "g", industryKey: "k", industryName: "n", fundType: "f",
  bizAgeBand: "y1_3", salesBand: "lt15k", amountBand: "k4_6",
  bizAgeYears: 1, salesManwon: 10000, amountManwon: 8000,
};

const dim = (dimension: DimensionKey, myValue: number, shortfallPct: number): DimensionCompare =>
  ({
    dimension, label: "", myValue, isFallback: false, stat: baseline.bizAgeYears,
    diffPct: 0, verdict: "below", shortfallPct, precedentLimit: 0, withinPrecedent: true,
  }) as DimensionCompare;

const dimensions = [dim("bizAge", 1, 60), dim("sales", 10000, 50), dim("amount", 8000, 40)];

afterEach(() => setLang("ko"));

describe("detailStats render-time text", () => {
  it("dimension labels follow the current language", () => {
    setLang("ko");
    expect(dimensionLabel("bizAge")).toBe("업력");
    expect(dimensionLabel("amount")).toBe("희망금액");
    setLang("en");
    expect(HANGUL.test(dimensionLabel("bizAge"))).toBe(false);
    expect(dimensionLabel("sales")).not.toBe("연매출");
  });

  it("ko text is unchanged", () => {
    setLang("ko");
    const age = recommendationText({ kind: "documents" }, { dimensions, baseline, query });
    expect(age.title).toBe("업력이 짧은 편입니다 — 안정성을 보여주는 서류를 꼼꼼히 준비하세요");
    expect(age.detail.startsWith("같은 조건 신청자의 평균 업력은 3.2년(중위값 2.5년)인데 귀하는 1.0년입니다. ")).toBe(true);
    const amt = recommendationText({ kind: "amount" }, { dimensions, baseline, query });
    expect(amt.title).toBe("희망금액이 평균보다 큽니다");
    expect(amt.detail).toBe(
      "같은 조건 신청자의 평균 신청금액은 5,000만원(중위값 4,000만원)인데 귀하는 8,000만원입니다." +
        " 매출 대비 신청금액 비율로 보면 귀하는 80%, 이 집단 평균은 25%입니다." +
        " 금액을 조정하면 상환부담이 줄어 심사에 유리할 수 있습니다.",
    );
  });

  it("a ko-built match re-renders in en without Hangul (stale snapshot not used)", () => {
    setLang("ko");
    const recs = buildRecommendations(dimensions, baseline, query);
    expect(recs).toHaveLength(2);
    expect(HANGUL.test(recs[0].title)).toBe(true); // snapshot is Korean
    setLang("en");
    for (const r of recs) {
      const t = recommendationText(r, { dimensions, baseline, query });
      expect(HANGUL.test(t.title)).toBe(false);
      expect(HANGUL.test(t.detail)).toBe(false);
      expect(t.detail.length).toBeGreaterThan(0);
    }
    const amt = recommendationText({ kind: "amount" }, { dimensions, baseline, query });
    expect(HANGUL.test(amt.detail)).toBe(false);
  });
});
