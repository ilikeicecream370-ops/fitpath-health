import type { report } from "./access";

type Member = Extract<Awaited<ReturnType<typeof report>>, { access: "active" }>;

export function milestones({ curve, goal }: Pick<Member, "curve" | "goal">) {
  if (goal === "maintain" || curve.length < 2) return curve.slice(0, 1);
  // The report includes week zero. Snap each quarter to a submitted curve point.
  const end = curve.length - 1;
  const indices = new Set(
    [0, 1, 2, 3, 4].map((q) => Math.round((q * end) / 4)),
  );
  return curve.filter((_, index) => indices.has(index));
}
