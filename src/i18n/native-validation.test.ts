/**
 * 네이티브 검증 말풍선은 OS/브라우저 언어로 나와 언어팩을 우회한다 —
 * 제약 속성(min/step)을 쓰는 입력은 반드시 우리 사전 문구로 바꿔야 한다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applicantDict } from "./dict/applicant";

describe("native validation messages", () => {
  it("en/ko dict has step, min, bad-input and required messages", () => {
    expect(applicantDict.en.valStep("0.1")).toBe("Please enter a multiple of 0.1.");
    expect(applicantDict.en.valMin("0")).toBe("Enter a value of 0 or more.");
    expect(applicantDict.en.valBadInput).toBe("Please enter a number.");
    expect(applicantDict.en.valRequired).toBe("Please fill in this field.");
    expect(applicantDict.ko.valStep("100")).toBe("100 단위로 입력해 주세요.");
  });

  it("Landing's constrained number input overrides the native bubble", () => {
    const src = readFileSync(join(process.cwd(), "src/pages/Landing.tsx"), "utf8");
    expect(src).toContain('type="number"');
    expect(src).toContain("onInvalid=");
    expect(src).toContain('setCustomValidity("")');
  });
});
