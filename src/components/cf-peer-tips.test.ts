import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CounterfactualCard from "./CounterfactualCard";
import { mapTipaResult } from "../adapters/modelResult";
import { buildMockResult } from "../domain/mockModel";
import type { ScoringRequest } from "../domain/types";

const q = {
  industryGroup: "food", industryKey: "56111", industryCode: "56111", industryName: "한식 일반 음식점업",
  fundType: "혁신성장촉진자금(운전)", bizAgeBand: "y1_3", salesBand: "lt15k", amountBand: "lt2k",
  region: "서울특별시 강남구", creditScore: 600, sohoScore: 700, salesY1Manwon: 10000,
  principalWon: 30000000, openedYm: "202409", ownershipType: "임차", employeeCount: 2,
} as unknown as ScoringRequest;

describe("mock counterfactual + peer tips", () => {
  it("mock raw maps to isMock=true, real raw does not", () => {
    const m = mapTipaResult({ schema: "tipa-v1", raw: buildMockResult(q, "ABC123DEF456", "ko") } as never, { lookupId: "ABC123DEF456", fallback: {} } as never);
    expect(m?.result.isMock).toBe(true);
    const raw = buildMockResult(q, "ABC123DEF456", "ko") as Record<string, unknown>;
    delete raw.mock;
    const r = mapTipaResult({ schema: "tipa-v1", raw } as never, { lookupId: "ABC123DEF456", fallback: {} } as never);
    expect(r?.result.isMock).toBeUndefined();
  });

  it("mock improvement text names the peer median and an action", () => {
    const raw = buildMockResult(q, "ABC123DEF456", "ko") as { opendata_CF: Record<string, unknown>; disclaimer: string };
    const ex = String(raw.opendata_CF.factor_1_explanation_ko);
    expect(ex).toContain("중앙값");
    expect(ex.length).toBeGreaterThan(80);
    expect(raw.disclaimer).not.toMatch(/데모|모의|mock/i);
  });

  it("card renders peer tips, and renders nothing without factors or tips", () => {
    const m = mapTipaResult({ schema: "tipa-v1", raw: buildMockResult(q, "ABC123DEF456", "ko") } as never, { lookupId: "ABC123DEF456", fallback: {} } as never);
    const html = renderToString(createElement(CounterfactualCard, {
      counterfactual: m!.result.counterfactual,
      peerTips: [{ title: "매출 규모를 키워 보세요", detail: "같은 조건 평균 매출은 1.2억 원입니다." }],
    }));
    expect(html).toContain("매출 규모를 키워 보세요");
    expect(html).not.toMatch(/시연|데모|mock/i);
    const empty = renderToString(createElement(CounterfactualCard, { counterfactual: { ...m!.result.counterfactual!, factors: [] } }));
    expect(empty).toBe("");
  });
});
