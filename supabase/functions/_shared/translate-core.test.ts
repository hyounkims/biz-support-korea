import { describe, it, expect } from "vitest";
import { hasHangul, isTranslatableKey, collectStrings, applyTranslations, chunkByUrlBudget } from "./translate-core";

describe("isTranslatableKey", () => {
  it("accepts translatable keys", () => {
    for (const k of ["final_explanation_ko", "x_text", "narrative", "factor_name", "message", "explanation", "disclaimer"])
      expect(isTranslatableKey(k)).toBe(true);
  });
  it("rejects others", () => {
    for (const k of ["factor_1_key", "feature", "risk_label", "risk_band", "fixed_address"])
      expect(isTranslatableKey(k)).toBe(false);
  });
});

describe("hasHangul", () => {
  it("detects", () => {
    expect(hasHangul("과세")).toBe(true);
    expect(hasHangul("abc")).toBe(false);
  });
});

describe("collectStrings", () => {
  it("plan example", () => {
    expect(collectStrings({ feature: "과세구분", factor_name: "과세구분", narrative: "설명", n: 1, arr: [{ message: "오류" }] }))
      .toEqual(["과세구분", "설명", "오류"]);
  });
  it("test_english_strings_skipped", () => {
    expect(collectStrings({ narrative: "abc", message: "메시지" })).toEqual(["메시지"]);
  });
  it("nested arrays, null/number ignored, untouched keys", () => {
    const v = { a: [[{ explanation: "가" }, { x_ko: "나" }]], message: null, narrative: 3, risk_label: "높음", risk_band: "높음", fixed_address: "서울", factor_1_key: "키", feature: "특징" };
    expect(collectStrings(v)).toEqual(["가", "나"]);
  });
});

describe("applyTranslations", () => {
  it("plan example", () => {
    expect(applyTranslations({ feature: "과세구분", factor_name: "과세구분" }, { 과세구분: "Tax type" }))
      .toEqual({ feature: "과세구분", factor_name: "Tax type" });
  });
  it("test_no_mutation", () => {
    const v = { factor_name: "과세구분", arr: [{ message: "오류" }] };
    const snap = JSON.stringify(v);
    const out = applyTranslations(v, { 과세구분: "Tax", 오류: "Err" }) as typeof v;
    expect(JSON.stringify(v)).toBe(snap);
    expect(out).not.toBe(v);
    expect(out.arr[0].message).toBe("Err");
  });
  it("test_untranslated_kept", () => {
    expect(applyTranslations({ message: "오류", narrative: "설명" }, { 설명: "Note" })).toEqual({ message: "오류", narrative: "Note" });
  });
  it("leaves non-translatable and primitives", () => {
    expect(applyTranslations({ risk_label: "높음", n: 1, z: null }, { 높음: "High" })).toEqual({ risk_label: "높음", n: 1, z: null });
  });
});

describe("chunkByUrlBudget", () => {
  it("keeps small input in one chunk", () => {
    expect(chunkByUrlBudget(["a", "b"], 100)).toEqual({ chunks: [["a", "b"]], oversize: [] });
  });
  it("empty input", () => {
    expect(chunkByUrlBudget([], 100)).toEqual({ chunks: [], oversize: [] });
  });
  it("sends oversize Hangul string aside", () => {
    const big = "가".repeat(2000);
    expect(chunkByUrlBudget([big, "a"], 3000)).toEqual({ chunks: [["a"]], oversize: [big] });
  });
  it("splits by encoded length, preserves order, respects budget", () => {
    const strs = Array.from({ length: 10 }, (_, i) => "가".repeat(10) + i); // 90+1+3 = 94 each
    const { chunks, oversize } = chunkByUrlBudget(strs, 300);
    expect(oversize).toEqual([]);
    expect(chunks.flat()).toEqual(strs);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.reduce((n, s) => n + encodeURIComponent(s).length + 3, 0)).toBeLessThanOrEqual(300);
    }
  });
});
