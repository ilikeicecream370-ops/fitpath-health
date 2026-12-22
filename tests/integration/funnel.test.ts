import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import { db } from "./helper";
import { body, filled } from "./sample";
import { createDraft, save, submit, current } from "../../lib/assessments";
import { pay } from "../../lib/access";
import { observe } from "../../lib/funnel";

const summary = () =>
  JSON.parse(
    execFileSync(process.execPath, ["scripts/funnel.mjs"], {
      encoding: "utf8",
    }),
  );
async function journey(id: string) {
  const row = await db.assessment.findUniqueOrThrow({
    where: { id },
    select: { journeyId: true },
  });
  return row.journeyId!;
}

it("summarizes only distinct started journeys and confirmed milestones", async () => {
  // Disposable database guarded by helper.ts; test files run serially.
  await db.funnelEvent.deleteMany();
  expect(summary()).toMatchObject({
    started: 0,
    completionPct: null,
    paymentConversionPct: null,
  });
  const a = await filled(0);
  const key = await journey(a.id);
  expect(key).toMatch(/^[0-9a-f-]{36}$/);
  expect([a.uid, a.id]).not.toContain(key);
  expect(JSON.stringify(await current(a.uid))).not.toContain(key);
  await createDraft(a.uid);
  const first = body(1);
  await save(a.uid, a.id, 1, first);
  await save(a.uid, a.id, 1, first);
  await expect(save(a.uid, a.id, 3, body(3))).rejects.toMatchObject({
    status: 409,
  });
  await expect(submit(a.uid, a.id, { version: 1 })).rejects.toThrow();
  await observe(a.uid, a.id, { kind: "restored" });
  const b = await filled();
  await submit(b.uid, b.id, { version: 5 });
  await submit(b.uid, b.id, { version: 5 });
  for (const kind of ["preview", "preview", "opened", "closed", "opened"])
    await observe(b.uid, b.id, { kind });
  const event = { assessmentId: b.id, eventId: crypto.randomUUID() };
  await Promise.all([pay(b.uid, event), pay(b.uid, event)]);
  const c = await createDraft(b.uid);
  expect(await journey(c.id)).not.toBe(await journey(b.id));
  for (let n = 1; n <= 5; n++) await save(b.uid, c.id, n, body(n));
  await submit(b.uid, c.id, { version: 5 });
  await pay(b.uid, { assessmentId: c.id, eventId: crypto.randomUUID() });
  const count = await db.funnelEvent.count();
  const result = summary();
  expect(result).toMatchObject({
    started: 3,
    submitted: 2,
    completionPct: 66.67,
    restored: 1,
    preview: 1,
    opened: 1,
    closed: 1,
    paid: 1,
    paymentConversionPct: 100,
  });
  expect(result.steps.map((s: { dropoffPct: number }) => s.dropoffPct)).toEqual(
    [0, 33.33, 0, 0, 0],
  );
  expect(JSON.stringify(result)).not.toContain(key);
  expect(await db.funnelEvent.count()).toBe(count);
  const rows = await db.funnelEvent.findMany({ where: { journeyId: key } });
  expect(rows.map((e) => e.kind).sort()).toEqual([
    "restored",
    "started",
    "step1",
  ]);
  expect(Object.keys(rows[0]!).sort()).toEqual([
    "journeyId",
    "kind",
    "occurredAt",
  ]);
});

it("keeps saving, submitting, restoring and paying when funnel writes fail", async () => {
  await db.$executeRaw`ALTER TABLE funnel_events ADD CONSTRAINT reject_funnel CHECK (false) NOT VALID`;
  try {
    const a = await filled();
    await observe(a.uid, a.id, { kind: "restored" });
    expect((await current(a.uid))?.version).toBe(5);
    await submit(a.uid, a.id, { version: 5 });
    expect(
      (await pay(a.uid, { assessmentId: a.id, eventId: crypto.randomUUID() }))
        .status,
    ).toBe("active");
    expect(
      await db.funnelEvent.count({ where: { journeyId: await journey(a.id) } }),
    ).toBe(0);
  } finally {
    await db.$executeRaw`ALTER TABLE funnel_events DROP CONSTRAINT reject_funnel`;
  }
});

it("purges expired journeys without deleting drafts or tracking them again", async () => {
  const a = await filled(1),
    b = await filled(1);
  const old = await journey(a.id);
  await db.assessment.update({
    where: { id: a.id },
    data: { createdAt: new Date(Date.now() - 31 * 86400000) },
  });
  execFileSync(process.execPath, [
    "node_modules/prisma/build/index.js",
    "db",
    "execute",
    "--schema",
    "prisma/schema.prisma",
    "--file",
    "scripts/funnel-cleanup.sql",
  ]);
  await save(a.uid, a.id, 2, body(2));
  expect(await journey(a.id)).toBeNull();
  expect(await db.funnelEvent.count({ where: { journeyId: old } })).toBe(0);
  expect(
    await db.funnelEvent.count({ where: { journeyId: await journey(b.id) } }),
  ).toBe(2);
});
