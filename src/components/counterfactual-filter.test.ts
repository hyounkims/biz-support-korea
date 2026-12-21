import { describe, expect, it } from "vitest";
import { directionTone, isImprovement } from "./CounterfactualCard";

describe("counterfactual filters", () => {
  it("isImprovement", () => {
    for (const s of ["Points to improve", "보완점", "Improvement point"]) expect(isImprovement(s)).toBe(true);
    for (const s of ["Reference factor", "Strength to keep", "참고 요인"]) expect(isImprovement(s)).toBe(false);
  });
  it("directionTone", () => {
    expect(directionTone("Lowers risk")).toBe("down");
    expect(directionTone("Current value lowers risk")).toBe("down");
    expect(directionTone("Raises risk")).toBe("up");
    expect(directionTone("위험을 낮춤")).toBe("down");
  });
});
