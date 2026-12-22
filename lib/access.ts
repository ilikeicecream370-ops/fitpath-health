import { record } from "./funnel";
import { z } from "zod";
import { db } from "./db";
import { digest } from "./session";
import { conflict, missing, Problem } from "./errors";
import { validate } from "./health";

export async function report(userId: string, id: string) {
  const row = await db.assessment.findFirst({
    where: { id, userId },
    select: {
      goal: true,
      weight: true,
      target: true,
      user: { select: { subscription: { select: { status: true } } } },
      report: { select: { id: true, createdAt: true, bmi: true } },
    },
  });
  if (!row) missing();
  if (!row.report) conflict("请先完成测评");
  const common = {
    reportId: row.report.id,
    createdAt: row.report.createdAt.toISOString(),
    bmi: Number(row.report.bmi),
    goal: row.goal,
    weight: Number(row.weight),
    target: Number(row.target),
  };
  if (row.user.subscription?.status !== "active")
    return {
      ...common,
      access: "free" as const,
      locked: ["摄入估算", "预计日期", "每周趋势"],
      message: "模拟订阅后可查看完整报告",
    };
  const details = await db.report.findUniqueOrThrow({
    where: { id: row.report.id },
    select: { algorithm: true, calories: true, targetDate: true, curve: true },
  });
  const curve = validate(
    z.array(z.object({ week: z.int(), kg: z.number(), date: z.string() })),
    details.curve,
  );
  return {
    ...common,
    access: "active" as const,
    algorithm: details.algorithm,
    calories: details.calories,
    targetDate: details.targetDate.toISOString().slice(0, 10),
    curve,
  };
}

export async function pay(userId: string, data: unknown) {
  if (process.env.DEMO_PAY !== "true") missing();
  const { eventId, assessmentId } = validate(
    z.strictObject({ eventId: z.uuid(), assessmentId: z.uuid() }),
    data,
  );
  const hash = digest(JSON.stringify([userId, assessmentId]));
  const { activated, receipt } = await db.$transaction(async (tx) => {
    const row = await tx.assessment.findFirst({
      where: { id: assessmentId, userId },
      select: { status: true },
    });
    if (!row) missing();
    if (row.status !== "submitted") conflict("请先生成报告");
    const inserted = await tx.paymentEvent.createMany({
      data: [{ id: eventId, userId, digest: hash, result: "active" }],
      skipDuplicates: true,
    });
    let activated = false;
    if (!inserted.count) {
      const existing = await tx.paymentEvent.findUniqueOrThrow({
        where: { id: eventId },
      });
      if (existing.userId !== userId || existing.digest !== hash)
        conflict("事件编号已使用");
    } else {
      const update = await tx.subscription.updateMany({
        where: { userId, status: "free" },
        data: { status: "active", activatedAt: new Date() },
      });
      activated = update.count === 1;
    }
    const sub = await tx.subscription.findUniqueOrThrow({ where: { userId } });
    if (sub.status !== "active" || !sub.activatedAt)
      throw new Problem(409, "INACTIVE", "订阅未激活");
    return {
      activated,
      receipt: {
        eventId,
        status: sub.status,
        activatedAt: sub.activatedAt.toISOString(),
      },
    };
  });
  if (activated) await record(assessmentId, "paid");
  return receipt;
}
