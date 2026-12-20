import { describe, expect, it } from "vitest";
import { calculate, edit, nextStep } from "../../lib/health";
const a = {
  sex: "female",
  age: 30,
  height: 168,
  weight: 72,
  target: 68,
  days: 3,
  goal: "lose",
} as const;
const now = new Date("2026-12-01T23:59:59Z");
it("rejects a non-existent step", () =>
  expect(() => edit({}, 6, {})).toThrow());
describe("reference calculation", () => {
  it("matches the independently tabulated example", () => {
    const r = calculate(a, now);
    expect(r).toMatchObject({
      bmi: 25.5,
      calories: 1970,
      targetDate: new Date("2027-03-23"),
    });
    expect(r.curve).toHaveLength(17);
    expect(r.curve[0]?.kg).toBe(72);
    expect(r.curve.at(-1)).toEqual({ kg: 68, date: "2027-03-23", week: 16 });
  });
  it("maintains a level curve and does not invent a deadline", () => {
    const r = calculate({ ...a, goal: "maintain", target: 72 }, now);
    expect(r.curve.map((p) => p.kg)).toEqual([72, 72]);
    expect(r.targetDate).toEqual(new Date("2026-12-01"));
    expect(r.calories).toBe(2189);
  });
  it("clamps the final partial week", () =>
    expect(
      calculate({ ...a, target: 71.9 }, now).curve.map((p) => p.kg),
    ).toEqual([72, 71.9]));
  it("covers male formula", () =>
    expect(calculate({ ...a, sex: "male" }, now).calories).toBe(2194));
  it.each([
    [0, 1576],
    [1, 1773],
    [2, 1773],
    [4, 1970],
    [5, 2167],
    [7, 2167],
  ])("maps %i activity days", (days, expected) =>
    expect(calculate({ ...a, days }, now).calories).toBe(expected),
  );
  it("accepts exact BMI floor", () =>
    expect(
      calculate({ ...a, height: 200, weight: 80, target: 74 }, now).bmi,
    ).toBe(20));
  it.each([20, 78])("accepts age %i", (age) =>
    expect(calculate({ ...a, age }, now).bmi).toBe(25.5),
  );
});
it.each([
  ["height", 0],
  ["height", null],
  ["height", 99.9],
  ["height", 250.1],
  ["height", Infinity],
  ["height", "170"],
  ["height", 170.01],
  ["weight", NaN],
  ["weight", -1],
  ["weight", 301],
  ["weight", 0],
  ["weight", undefined],
  ["age", 19],
  ["age", 79],
  ["age", 21.3],
  ["age", null],
  ["age", "22 OR 1=1"],
  ["days", -1],
  ["days", 8],
  ["days", 0.5],
  ["days", true],
  ["goal", "gain"],
  ["sex", "x"],
  ["target", 72],
  ["target", 73],
  ["target", 50],
  ["target", 3000],
  ["goal", "maintain"],
  ["subscription_status", "active"],
])("rejects %s = %s", (k, v) =>
  expect(() => calculate({ ...a, [String(k)]: v }, now)).toThrow(),
);
it("invalidates a dependent target on weight change", () =>
  expect(nextStep(edit(a, 3, { height: 168, weight: 70 }))).toBe(4));
it("keeps target on identical updates", () =>
  expect(nextStep(edit(a, 3, { height: 168, weight: 72 }))).toBe(6));
it("rejects fields from another step", () =>
  expect(() => edit({}, 1, { goal: "lose", age: 42 })).toThrow());
