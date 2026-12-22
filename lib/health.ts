import { lossError, targetLimits } from "./target";
import { limits, roundedBmi } from "./measurements";
import { ageHint, ageRange } from "./age";
import { z } from "zod";
import { Problem } from "./errors";

const measure = (min: number, max: number) =>
  z
    .number()
    .min(min)
    .max(max)
    .refine((n) => Number.isInteger(n * 10));
const fields = {
  goal: z.enum(["lose", "maintain"]),
  sex: z.enum(["female", "male"]),
  age: z.int().min(ageRange.min).max(ageRange.max),
  height: measure(limits.height.min, limits.height.max),
  weight: measure(limits.weight.min, limits.weight.max),
  target: measure(targetLimits.min, targetLimits.max),
  days: z.int().min(0).max(7),
};
const complete = z.strictObject(fields);
export type Answers = z.infer<typeof complete>;
export const frequencyInput = complete.pick({ days: true });
const steps = [
  complete.pick({ goal: true }),
  complete.pick({ sex: true, age: true }),
  complete.pick({ height: true, weight: true }),
  complete.pick({ target: true }),
  frequencyInput,
];
const hints: Record<keyof Answers, string> = {
  goal: "请选择减重或维持体重",
  sex: "请选择性别",
  age: ageHint,
  height: "身高应为 100 至 250 厘米，最多一位小数",
  weight: "体重应为 30 至 300 千克，最多一位小数",
  target: "目标体重应为 30 至 300 千克，最多一位小数",
  days: "每周运动天数应为 0 至 7 的整数",
};
export function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const key = String(result.error.issues[0]?.path[0] ?? "");
  const message = Object.hasOwn(hints, key)
    ? hints[key as keyof Answers]
    : "输入字段或格式有误";
  throw new Problem(422, "INVALID_INPUT", message, key || undefined);
}
export function nextStep(a: Partial<Answers>): number {
  const index = steps.findIndex(
    (s) =>
      !s.safeParse(
        Object.fromEntries(
          Object.keys(s.shape).map((k) => [k, Reflect.get(a, k)]),
        ),
      ).success,
  );
  return index < 0 ? 6 : index + 1;
}
function verifyTarget(a: Partial<Answers>) {
  if (
    a.target === undefined ||
    a.weight === undefined ||
    a.height === undefined
  )
    return;
  let error = "";
  if (a.goal === "maintain" && a.target !== a.weight)
    error = "维持模式下目标应等于当前体重";
  if (a.goal === "lose") error = lossError(a.height, a.weight, a.target);
  if (error) throw new Problem(422, "INVALID_TARGET", error, "target");
}
export function edit(
  previous: Partial<Answers>,
  step: number,
  input: unknown,
): Partial<Answers> {
  const schema = steps[step - 1];
  if (!schema) throw new Problem(422, "BAD_STEP", "步骤不存在");
  const updated = { ...previous, ...validate<Partial<Answers>>(schema, input) };
  if (
    (step === 3 && updated.goal === "maintain") ||
    updated.goal !== previous.goal ||
    updated.weight !== previous.weight ||
    updated.height !== previous.height
  )
    delete updated.target;
  verifyTarget(updated);
  return updated;
}
export const algorithmVersion = "demo-v1";
const day = 86400000;
export function calculate(input: unknown, now: Date) {
  const a = validate(complete, input);
  verifyTarget(a);
  const rest =
    10 * a.weight + 6.25 * a.height - 5 * a.age + (a.sex === "male" ? 5 : -161);
  const activity =
    a.days === 0 ? 120 : a.days <= 2 ? 135 : a.days <= 4 ? 150 : 165;
  const calories = Math.round(
    (rest * activity * (a.goal === "lose" ? 90 : 100)) / 10000,
  );
  // Integer hundredths of a kilogram avoid an extra week from floating point drift.
  const start = Math.round(a.weight * 100),
    end = Math.round(a.target * 100);
  const weeks = Math.ceil((start - end) / 25);
  const midnight = Math.floor(now.getTime() / day) * day;
  const targetDate = new Date(midnight + weeks * 7 * day);
  const curve = Array.from({ length: (weeks || 1) + 1 }, (_, week) => ({
    week,
    kg: Math.max(end, start - week * 25) / 100,
    date: new Date(midnight + week * 7 * day).toISOString().slice(0, 10),
  }));
  return {
    bmi: roundedBmi(a.height, a.weight),
    calories,
    targetDate,
    curve,
    createdAt: now,
    algorithm: algorithmVersion,
  };
}
