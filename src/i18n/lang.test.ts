import { describe, expect, it } from "vitest";
import { detectLang, getLang, pick, setLang } from "./lang";
import { withLangParam } from "./LanguageProvider";

describe("lang", () => {
  it("detectLang", () => {
    expect(detectLang("?lang=en")).toBe("en");
    expect(detectLang("?lang=fr")).toBe("ko");
    expect(detectLang("")).toBe("ko");
  });
  it("setLang/pick", () => {
    setLang("en");
    expect(getLang()).toBe("en");
    expect(pick({ ko: "심사 중", en: "Under review" })).toBe("Under review");
    setLang("ko");
    expect(pick({ ko: "심사 중", en: "Under review" })).toBe("심사 중");
  });
  it("withLangParam", () => {
    expect(withLangParam("?step=2", "en")).toBe("?step=2&lang=en");
    expect(withLangParam("?lang=en", "ko")).toBe("");
  });
});
