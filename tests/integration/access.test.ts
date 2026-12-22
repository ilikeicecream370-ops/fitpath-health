import { it, expect } from "vitest";
import { db, user } from "./helper";
import { filled } from "./sample";
import { submit } from "../../lib/assessments";
import { pay, report } from "../../lib/access";
async function ready() {
  const a = await filled();
  await submit(a.uid, a.id, { version: 5 });
  return { ...a, event: { eventId: crypto.randomUUID(), assessmentId: a.id } };
}
it("uses a positive allowlist for previews", async () => {
  const a = await ready();
  const r = await report(a.uid, a.id);
  expect(Object.keys(r).sort()).toEqual([
    "access",
    "bmi",
    "createdAt",
    "goal",
    "locked",
    "message",
    "reportId",
    "target",
    "weight",
  ]);
  expect(r).toMatchObject({ bmi: 25.5, access: "free" });
});
it("refuses third party access even for a paid reader", async () => {
  const a = await ready(),
    b = await ready();
  await pay(b.uid, b.event);
  await expect(report(b.uid, a.id)).rejects.toMatchObject({ status: 404 });
  await expect(pay(b.uid, a.event)).rejects.toMatchObject({ status: 404 });
});
it("rejects unfinished assessments", async () => {
  const a = await filled(2);
  await expect(report(a.uid, a.id)).rejects.toMatchObject({ status: 409 });
  await expect(
    pay(a.uid, { eventId: crypto.randomUUID(), assessmentId: a.id }),
  ).rejects.toMatchObject({ status: 409 });
});
it("rejects unrecognized authority fields", async () => {
  const a = await ready();
  await expect(
    pay(a.uid, { ...a.event, userId: (await user()).id }),
  ).rejects.toMatchObject({ status: 422 });
});
it("activates once on concurrent duplicate callbacks and preserves report identity", async () => {
  const a = await ready();
  const preview = await report(a.uid, a.id);
  const results = await Promise.all([pay(a.uid, a.event), pay(a.uid, a.event)]);
  expect(results[0]).toEqual(results[1]);
  expect(await pay(a.uid, a.event)).toEqual(results[0]);
  expect(await db.paymentEvent.count({ where: { userId: a.uid } })).toBe(1);
  const after = await report(a.uid, a.id);
  expect(after).toMatchObject({
    reportId: preview.reportId,
    createdAt: preview.createdAt,
    access: "active",
    algorithm: "demo-v1",
    calories: 1970,
  });
  if (after.access !== "active") throw Error("missing details");
  expect(after.curve).toHaveLength(17);
  expect(after.curve.at(-1)?.kg).toBe(68);
  expect(
    (await pay(a.uid, { ...a.event, eventId: crypto.randomUUID() }))
      .activatedAt,
  ).toBe(results[0].activatedAt);
});
it("rejects event collisions between different reports", async () => {
  const a = await ready(),
    b = await ready();
  await pay(a.uid, a.event);
  await expect(
    pay(b.uid, { ...b.event, eventId: a.event.eventId }),
  ).rejects.toMatchObject({ status: 409 });
  expect((await report(b.uid, b.id)).access).toBe("free");
});
it("rolls the event back if subscription activation fails, then retries", async () => {
  const a = await ready();
  // Temporary database constraint forces the update after event insertion to fail.
  await db.$executeRaw`ALTER TABLE subscriptions ADD CONSTRAINT test_fail CHECK (subscription_status <> 'active') NOT VALID`;
  try {
    await expect(pay(a.uid, a.event)).rejects.toThrow();
    expect(await db.paymentEvent.count({ where: { userId: a.uid } })).toBe(0);
    expect((await report(a.uid, a.id)).access).toBe("free");
  } finally {
    await db.$executeRaw`ALTER TABLE subscriptions DROP CONSTRAINT test_fail`;
  }
  expect((await pay(a.uid, a.event)).status).toBe("active");
});

it("reads the stored algorithm only after activation", async () => {
  const a = await ready();
  const { reportId } = await report(a.uid, a.id);
  await db.report.update({
    where: { id: reportId },
    data: { algorithm: "unknown-test" },
  });
  expect(await report(a.uid, a.id)).not.toHaveProperty("algorithm");
  await pay(a.uid, a.event);
  const active = await report(a.uid, a.id);
  expect(active).toMatchObject({ access: "active", algorithm: "unknown-test" });
  expect(Object.keys(active).sort()).toEqual([
    "access",
    "algorithm",
    "bmi",
    "calories",
    "createdAt",
    "curve",
    "goal",
    "reportId",
    "target",
    "targetDate",
    "weight",
  ]);
});
