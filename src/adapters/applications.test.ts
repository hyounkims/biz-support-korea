import { describe, expect, it, vi } from "vitest";

vi.mock("./supabaseClient", () => ({ supabase: {} }));

import { pickLocalizedRow, DECISION_LABEL } from "./applications";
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
