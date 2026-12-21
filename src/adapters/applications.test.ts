import { describe, expect, it, vi } from "vitest";

vi.mock("./supabaseClient", () => ({ supabase: {} }));

import { pickLocalizedRow, localizeErrorMessage, DECISION_LABEL } from "./applications";
import { mapTipaResult, type StoredTipaResult } from "./modelResult";
import { searchIndustryCodes, creditBandLabel } from "./taxonomy";
import { setLang } from "../i18n/lang";

const R = { schema: "tipa-v1", raw: {} };
const E = { schema: "tipa-v1", raw: { message: "en" } };

describe("pickLocalizedRow", () => {
  it("en without result_en while done -> pending translation", () => {
    expect(
      pickLocalizedRow({ status: "done", result: R, result_en: null, error_message: null }, "en"),
    ).toEqual({ result: R, errorMessage: null, translationPending: true });
  });
  it("en with result_en -> english", () => {
    expect(
      pickLocalizedRow({ status: "done", result: R, result_en: E, error_message: null }, "en"),
    ).toEqual({ result: E, errorMessage: null, translationPending: false });
  });
  it("ko ignores english columns", () => {
    expect(
      pickLocalizedRow(
        { status: "error", result: null, error_message: "실패", error_message_en: "Failed" },
        "ko",
      ),
    ).toEqual({ result: null, errorMessage: "실패", translationPending: false });
  });
  it("test_en_error_preferred", () => {
    expect(
      pickLocalizedRow(
        { status: "error", result: null, error_message: "실패", error_message_en: "Failed" },
        "en",
      ),
    ).toEqual({ result: null, errorMessage: "Failed", translationPending: false });
  });
});

describe("modelResult hidden factor", () => {
  it("test_hidden_factor_by_feature", () => {
    const stored: StoredTipaResult = {
      schema: "tipa-v1",
      raw: {
        ensemble: { probability: 0.1, risk_label: "양호" },
        shap_top3: [
          { feature: "과세구분", factor_name: "Tax type", mean_shap_value: 0.1 },
          { feature: "CB신용평점", factor_name: "CB credit score", mean_shap_value: 0.2 },
        ],
      },
    };
    const m = mapTipaResult(stored, { lookupId: "X", fallback: {} });
    expect(m!.result.reasons.map((r) => r.text)).toEqual(["CB credit score"]);
  });
});

describe("language-aware helpers", () => {
  it("labels follow lang", () => {
    setLang("en");
    expect(DECISION_LABEL.held).toBe("On hold");
    expect(creditBandLabel({ min: null, max: 500 } as never)).toBe("Below 500");
    setLang("ko");
    expect(DECISION_LABEL.held).toBe("보류");
    expect(creditBandLabel({ min: 700, max: null } as never)).toBe("700점 이상");
  });
  it("industry search matches english name in en", () => {
    const all = [{ code: "47111", name: "슈퍼마켓" }] as never;
    setLang("en");
    const hits = searchIndustryCodes(all, "SUPER");
    setLang("ko");
    const koHits = searchIndustryCodes(all, "SUPER");
    expect(hits).toHaveLength(1);
    expect(koHits).toHaveLength(0);
  });
});

describe("shap_top3 enumerable labels", () => {
  const stored = (): StoredTipaResult => ({
    schema: "tipa-v1",
    raw: {
      ensemble: { probability: 0.1, risk_label: "양호" },
      shap_top3: [
        { feature: "SOHO신용평점", factor_name: "SOHO신용평점", input_value_text: "0점", mean_shap_value: 0.231 },
      ],
    },
  });
  it("localizes factor name and value text in en", () => {
    setLang("en");
    try {
      const m = mapTipaResult(stored(), { lookupId: "X", fallback: {} });
      expect(m!.result.reasons.map((r) => r.text)).toEqual(["SOHO credit score (0 pts)"]);
    } finally {
      setLang("ko");
    }
  });
  it("keeps Korean output unchanged in ko", () => {
    setLang("ko");
    const m = mapTipaResult(stored(), { lookupId: "X", fallback: {} });
    expect(m!.result.reasons.map((r) => r.text)).toEqual(["SOHO신용평점 (0점)"]);
  });
});

describe("localizeErrorMessage", () => {
  const H = /[㄰-㆏가-힯]/;
  const en = (m: string) => {
    setLang("en");
    try {
      return localizeErrorMessage(m, "en");
    } finally {
      setLang("ko");
    }
  };
  it("translates each server template, no Hangul, keeps codes and tails", () => {
    const cases: [string, string[]][] = [
      ["추가 정보 없이 접수된 건입니다. 다시 신청해 주세요. (없는 항목: abc, def)", ["abc, def", "apply again"]],
      ["모형 서버 인증에 실패했습니다(토큰 확인 필요).", ["Authentication"]],
      ["모형 서버가 요청을 거부했습니다 (422): {\"detail\":\"bad\"}", ["422", "{\"detail\":\"bad\"}"]],
      ["모형 서버 오류 (503): upstream down", ["503", "upstream down"]],
      ["모형 서버 호출 실패: fetch failed", ["fetch failed"]],
      ["모형 서버에서 작업을 찾을 수 없습니다(만료되었거나 접수되지 않았습니다). 다시 신청해 주세요.", ["not found"]],
      ["모형 추론 실패 (INFERENCE_FAILED): Model inference failed", ["INFERENCE_FAILED", "Model inference failed"]],
      ["모형 추론 실패 (UNKNOWN): 사유 없음", ["UNKNOWN"]],
      ["모형 서버 응답을 오래 기다렸지만 결과를 받지 못했습니다. 다시 신청해 주세요.", ["too long"]],
    ];
    for (const [ko, parts] of cases) {
      const out = en(ko);
      expect(out).not.toMatch(H);
      for (const p of parts) expect(out).toContain(p);
    }
  });
  it("ko unchanged; unknown Korean -> generic English; English passes through", () => {
    expect(localizeErrorMessage("모형 추론 실패 (X): y", "ko")).toBe("모형 추론 실패 (X): y");
    expect(en("알 수 없는 오류")).toBe("The review could not be completed. Please apply again.");
    expect(en("plain english")).toBe("plain english");
  });
  it("pickLocalizedRow en never surfaces Hangul error text", () => {
    const row = { status: "error", result: null, error_message: "모형 추론 실패 (E1): boom" };
    setLang("en");
    const a = pickLocalizedRow(row, "en").errorMessage;
    const b = pickLocalizedRow({ ...row, error_message_en: "모형 추론 실패 (E1): boom" }, "en").errorMessage;
    setLang("ko");
    for (const o of [a, b]) {
      expect(o).not.toMatch(H);
      expect(o).toContain("E1");
    }
  });
});
