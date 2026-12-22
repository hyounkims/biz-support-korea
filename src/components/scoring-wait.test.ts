import { describe, expect, it } from "vitest";
import { remainingSeconds } from "./ScoringWaitPanel";

describe("remainingSeconds", () => {
  const now = Date.parse("2026-12-22T00:00:00Z");
  it("counts down", () => {
    expect(remainingSeconds("2026-12-22T00:00:10Z", now)).toBe(10);
  });
  it("ceils partial seconds", () => {
    expect(remainingSeconds("2026-12-22T00:00:00.400Z", now)).toBe(1);
  });
  it("never negative", () => {
    expect(remainingSeconds("2026-12-21T23:59:00Z", now)).toBe(0);
  });
  it("invalid -> 0", () => {
    expect(remainingSeconds("nope", now)).toBe(0);
  });
});
