import { expect, test } from "vitest";
import { lossError, targetRange } from "../../lib/target";

test("loss range respects field floor, exact BMI boundary and strict upper bound", () => {
  expect(targetRange(100, 30.1)).toEqual({ min: 30, max: 30 });
  expect(targetRange(200, 300)).toEqual({ min: 74, max: 299.9 });
  expect(lossError(200, 80, 74)).toBe("");
  expect(lossError(200, 80, 73.9)).toContain("BMI");
  expect(lossError(100, 50, 29.9)).toContain("30");
  expect(lossError(168, 72, 72)).toContain("低于当前");
  expect(targetRange(168, 52.3)).toEqual({ min: 52.3, max: 52.2 });
});
