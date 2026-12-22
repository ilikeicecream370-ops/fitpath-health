import { it, expect } from "vitest";
import { db } from "./helper";
it("migrates the domain and funnel tables", async () => {
  const rows = await db.$queryRaw<
    { tablename: string }[]
  >`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  expect(rows.map((r) => r.tablename).sort()).toEqual([
    "assessments",
    "funnel_events",
    "payment_events",
    "reports",
    "sessions",
    "subscriptions",
    "users",
  ]);
});
it("refuses two open drafts and out of range values even below the API", async () => {
  const { id: userId } = await db.user.create({ data: {} });
  await expect(
    db.assessment.create({ data: { userId, age: -1 } }),
  ).rejects.toThrow();
  await db.assessment.create({ data: { userId } });
  await expect(
    db.assessment.create({ data: { userId } }),
  ).rejects.toMatchObject({ code: "P2002" });
});
it("one report per assessment", async () => {
  const a = await db.assessment.create({ data: { user: { create: {} } } });
  const data = {
    assessmentId: a.id,
    createdAt: new Date(),
    calories: 2000,
    bmi: 21,
    curve: [],
    targetDate: new Date(),
    algorithm: "test",
  };
  await db.report.create({ data });
  await expect(db.report.create({ data })).rejects.toMatchObject({
    code: "P2002",
  });
});
