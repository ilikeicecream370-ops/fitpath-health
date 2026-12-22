import { record, savedSteps } from "./funnel";
import { Prisma, type Assessment } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { digest } from "./session";
import {
  algorithmVersion,
  frequencyInput,
  calculate,
  edit,
  nextStep,
  validate,
  type Answers,
} from "./health";
import { missing, conflict, Problem } from "./errors";

function answers(row: Assessment): Partial<Answers> {
  const { goal, age, sex, height, weight, target, days } = row;
  return {
    ...(goal && { goal }),
    ...(sex && { sex }),
    ...(age !== null && { age }),
    ...(height && { height: height.toNumber() }),
    ...(weight && { weight: weight.toNumber() }),
    ...(target && { target: target.toNumber() }),
    ...(days !== null && { days }),
  };
}
function snapshot(row: Assessment) {
  const values = answers(row);
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    answers: values,
    next: nextStep(values),
  };
}
export async function current(userId: string) {
  const row = await db.assessment.findFirst({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return row ? snapshot(row) : null;
}
export async function createDraft(userId: string) {
  const confirmed = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
    const found = await tx.assessment.findFirst({
      where: { userId, status: "draft" },
    });
    return snapshot(
      found ?? (await tx.assessment.create({ data: { userId } })),
    );
  });
  await record(confirmed.id, "started");
  return confirmed;
}
// Serialize writes only on the owned row. Re-check status and version after acquiring the lock.
async function locked(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
) {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM assessments WHERE id=${id}::uuid AND "userId"=${userId}::uuid FOR UPDATE`;
  if (!rows.length) missing();
  return tx.assessment.findUniqueOrThrow({ where: { id } });
}
const version = z.int().min(0).max(2147483646);
export async function save(
  userId: string,
  id: string,
  step: number,
  input: unknown,
) {
  const body = validate(
    z.strictObject({
      version,
      requestId: z.uuid(),
      answers: z.record(z.string(), z.unknown()),
    }),
    input,
  );
  const hash = digest(
    JSON.stringify([
      step,
      body.version,
      Object.entries(body.answers).sort(([a], [b]) => a.localeCompare(b)),
    ]),
  );
  const confirmed = await db.$transaction(async (tx) => {
    const row = await locked(tx, userId, id);
    if (row.status !== "draft") conflict("报告已生成，无法修改原测评");
    if (row.lastKey === body.requestId) {
      if (row.lastDigest !== hash) conflict("请求编号已使用");
      return snapshot(row);
    }
    if (row.version !== body.version) conflict();
    const prev = answers(row);
    if (step > nextStep(prev)) conflict("请先完成前面的步骤");
    const values = edit(prev, step, body.answers);
    return snapshot(
      await tx.assessment.update({
        where: { id },
        data: {
          ...values,
          target: values.target ?? null,
          lastKey: body.requestId,
          lastDigest: hash,
          version: { increment: 1 },
        },
      }),
    );
  });
  await record(id, savedSteps[step - 1]!);
  return confirmed;
}
export async function submit(userId: string, id: string, input: unknown) {
  const body = validate(z.strictObject({ version }), input);
  const confirmed = await db.$transaction(async (tx) => {
    const row = await locked(tx, userId, id);
    if (row.status === "submitted") {
      const report = await tx.report.findUniqueOrThrow({
        where: { assessmentId: id },
        select: { id: true },
      });
      return { reportId: report.id, status: row.status };
    }
    if (row.version !== body.version) conflict();
    const result = calculate(answers(row), new Date());
    const report = await tx.report.create({
      data: { assessmentId: id, ...result },
      select: { id: true },
    });
    await tx.assessment.update({
      where: { id },
      data: { status: "submitted" },
    });
    return { reportId: report.id, status: "submitted" as const };
  });
  await record(id, "submitted");
  return confirmed;
}

export async function simulate(userId: string, id: string, input: unknown) {
  const { days } = validate(frequencyInput, input);
  const row = await db.assessment.findFirst({
    where: { id, userId },
    include: {
      user: { select: { subscription: { select: { status: true } } } },
      report: { select: { createdAt: true, algorithm: true } },
    },
  });
  if (!row) missing();
  if (row.status !== "submitted" || !row.report) conflict("请先生成报告");
  if (row.user.subscription?.status !== "active")
    throw new Problem(403, "MEMBERSHIP_REQUIRED", "请先解锁完整报告");
  if (row.report.algorithm !== algorithmVersion)
    conflict("此报告版本暂不支持模拟");
  const { calories } = calculate(
    { ...answers(row), days },
    row.report.createdAt,
  );
  return { days, calories };
}

export async function history(userId: string, params: URLSearchParams) {
  const { cursor, limit } = validate(
    z.strictObject({
      cursor: z.uuid().optional(),
      limit: z
        .string()
        .regex(/^([1-9]|1[0-9]|20)$/)
        .default("6")
        .transform(Number),
    }),
    Object.fromEntries(params),
  );
  const assessment = { userId, status: "submitted" as const };
  const anchor = cursor
    ? await db.report.findFirst({
        where: { assessment, assessmentId: cursor },
        select: { createdAt: true },
      })
    : null;
  if (cursor && !anchor) missing();
  const rows = await db.report.findMany({
    where: {
      assessment,
      ...(anchor && {
        OR: [
          { createdAt: { lt: anchor.createdAt } },
          { createdAt: anchor.createdAt, assessmentId: { lt: cursor } },
        ],
      }),
    },
    orderBy: [{ createdAt: "desc" }, { assessmentId: "desc" }],
    take: limit + 1,
    select: {
      assessmentId: true,
      createdAt: true,
      assessment: { select: { goal: true, days: true } },
    },
  });
  const items = rows
    .slice(0, limit)
    .map(({ assessmentId, createdAt, assessment }) => ({
      id: assessmentId,
      createdAt: createdAt.toISOString(),
      goal: assessment.goal,
      days: assessment.days,
    }));
  return {
    items,
    nextCursor: rows.length > limit ? items[limit - 1]!.id : null,
  };
}
