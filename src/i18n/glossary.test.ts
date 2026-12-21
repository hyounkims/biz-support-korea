import { afterEach, describe, expect, it } from "vitest";
import { createTranslator, tr } from "./glossary";
import { setLang } from "./lang";

const t = createTranslator({ 서울특별시: "Seoul", 강남구: "Gangnam-gu", "서울특별시 강남구": "Seoul Special" });
afterEach(() => setLang("ko"));

describe("glossary", () => {
  it("ko unchanged", () => {
    expect(t("강남구")).toBe("강남구");
  });
  it("token split", () => {
    setLang("en");
    expect(createTranslator({ 서울특별시: "Seoul", 강남구: "Gangnam-gu" })("서울특별시 강남구")).toBe("Seoul Gangnam-gu");
  });
  it("exact beats split", () => {
    setLang("en");
    expect(t("서울특별시 강남구")).toBe("Seoul Special");
  });
  it("test_unknown_term_passthrough", () => {
    setLang("en");
    expect(tr("없는말")).toBe("없는말");
  });
  it("test_partial_tokens_passthrough", () => {
    setLang("en");
    expect(createTranslator({ 서울특별시: "Seoul" })("서울특별시 없는구")).toBe("서울특별시 없는구");
  });
  it("empty", () => {
    setLang("en");
    expect(tr("")).toBe("");
  });
});
