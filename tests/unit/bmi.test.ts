import { expect, it } from "vitest";
import { previewBmi } from "../../lib/measurements";
import { calculate } from "../../lib/health";

it.each([
  [168, 72, 25.5],
  [168.5, 72.3, 25.5],
  [200, 80.1, 20],
  [200, 80.2, 20.1],
  [200, 80.3, 20.1],
  [100, 30, 30],
  [104, 33.8, 31.3],
  [112, 274.4, 218.8],
  [250, 300, 48],
] as const)(
  "matches the report at %s cm and %s kg",
  (height, weight, expected) => {
    const report = calculate(
      {
        height,
        weight,
        age: 30,
        sex: "female",
        days: 3,
        goal: "maintain",
        target: weight,
      },
      new Date("2026-12-01"),
    );
    expect(previewBmi(height, weight)).toBe(expected);
    expect(report.bmi).toBe(expected);
  },
);

it.each([undefined, 0, NaN, Infinity, 99.9, 250.1, 168.55])(
  "hides invalid height %s",
  (height) => {
    expect(previewBmi(height, 72)).toBeUndefined();
  },
);
it.each([undefined, 0, NaN, Infinity, 29.9, 300.1, 72.33])(
  "hides invalid weight %s",
  (weight) => {
    expect(previewBmi(168, weight)).toBeUndefined();
  },
);
