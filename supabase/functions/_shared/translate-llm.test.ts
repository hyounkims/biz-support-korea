import { describe, it, expect } from "vitest";
import { buildTranslationRequest, parseTranslationResponse, TRANSLATION_SCHEMA } from "./translate-llm";

describe("parseTranslationResponse", () => {
  it("keeps expected, drops unexpected", () => {
    expect(parseTranslationResponse('{"translations":[{"ko":"주의","en":"Caution"},{"ko":"x","en":"y"}]}', ["주의"]))
      .toEqual({ 주의: "Caution" });
  });
  it("test_bad_json_returns_empty", () => {
    expect(parseTranslationResponse("not json", ["주의"])).toEqual({});
    expect(parseTranslationResponse('{"a":1}', ["주의"])).toEqual({});
    expect(parseTranslationResponse("null", ["주의"])).toEqual({});
  });
  it("test_empty_en_dropped", () => {
    expect(parseTranslationResponse('{"translations":[{"ko":"주의","en":"  "}]}', ["주의"])).toEqual({});
  });
});

describe("buildTranslationRequest", () => {
  it("filters glossary to relevant entries", () => {
    const r = buildTranslationRequest(["주의 구간입니다."], { 주의: "Caution", 위험: "High risk" });
    expect(r.system).toContain("주의 = Caution");
    expect(r.system).not.toContain("위험");
    expect(JSON.parse(r.userText)).toEqual(["주의 구간입니다."]);
  });
  it("omits Glossary header when nothing matches", () => {
    expect(buildTranslationRequest(["abc"], { 위험: "High" }).system).not.toContain("Glossary:");
  });
  it("schema requires translations", () => {
    expect(TRANSLATION_SCHEMA.required).toEqual(["translations"]);
  });
});
