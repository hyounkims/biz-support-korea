import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n/lang";
import { formatManwon, formatSignedPct, formatYears } from "./format";

afterEach(() => setLang("ko"));

describe("format ko", () => {
  it("manwon", () => {
    expect(formatManwon(1000)).toBe("1,000만원");
    expect(formatManwon(10000)).toBe("1.0억원");
    expect(formatManwon(150000)).toBe("15억원");
    expect(formatManwon(0)).toBe("0만원");
  });
  it("years", () => {
    expect(formatYears(0.5)).toBe("6개월");
    expect(formatYears(0.01)).toBe("1개월");
    expect(formatYears(2.5)).toBe("2.5년");
  });
  it("signed pct", () => {
    expect(formatSignedPct(12.4)).toBe("+12%");
    expect(formatSignedPct(-3)).toBe("-3%");
  });
});

describe("format en", () => {
  it("manwon", () => {
    setLang("en");
    expect(formatManwon(1000)).toBe("KRW 10M");
    expect(formatManwon(150000)).toBe("KRW 1.5B");
    expect(formatManwon(500)).toBe("KRW 5M");
    expect(formatManwon(150)).toBe("KRW 1.5M");
    expect(formatManwon(1000000)).toBe("KRW 10B");
  });
  it("years", () => {
    setLang("en");
    expect(formatYears(0.5)).toBe("6 mo");
    expect(formatYears(2.5)).toBe("2.5 yrs");
  });
  it("signed pct unchanged", () => {
    setLang("en");
    expect(formatSignedPct(5)).toBe("+5%");
  });
});
