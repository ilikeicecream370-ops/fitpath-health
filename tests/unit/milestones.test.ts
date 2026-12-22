import { expect, it } from "vitest";
import { milestones } from "../../lib/milestones";
import { calculate } from "../../lib/health";

for (const [target, weeks] of [
  [68, [0, 4, 8, 12, 16]],
  [71.9, [0, 1]],
  [71.7, [0, 1, 2]],
  [71.4, [0, 1, 2, 3]],
  [70.9, [0, 1, 3, 4, 5]],
  [72, [0]],
] as const) {
  it("uses distinct weekly points for 72 to " + target, () => {
    const goal = target === 72 ? "maintain" : "lose";
    const { curve } = calculate(
      {
        goal,
        weight: 72,
        target,
        sex: "female",
        height: 168,
        age: 30,
        days: 3,
      },
      new Date("2026-12-01T00:00:00Z"),
    );
    const route = milestones({ goal, curve });
    expect(route.map((p) => p.week)).toEqual(weeks);
    route.forEach((p, i) => expect(p).toBe(curve[weeks[i]!]));
    expect(route.at(-1)?.kg).toBe(target);
    if (target === 68)
      expect(route.map((p) => [p.date, p.kg])).toEqual([
        ["2026-12-01", 72],
        ["2026-12-29", 71],
        ["2027-01-26", 70],
        ["2027-02-23", 69],
        ["2027-03-23", 68],
      ]);
  });
}
