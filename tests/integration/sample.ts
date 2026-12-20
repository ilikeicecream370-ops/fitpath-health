import { user } from "./helper";
import { createDraft, save } from "../../lib/assessments";
export const steps = [
  { goal: "lose" },
  { sex: "female", age: 30 },
  { height: 168, weight: 72 },
  { target: 68 },
  { days: 3 },
];
export const body = (n: number) => ({
  version: n - 1,
  requestId: crypto.randomUUID(),
  answers: steps[n - 1],
});
export async function filled(count = 5) {
  const { id: uid, token } = await user();
  const { id } = await createDraft(uid);
  for (let step = 1; step <= count; step++)
    await save(uid, id, step, body(step));
  return { uid, id, token };
}
