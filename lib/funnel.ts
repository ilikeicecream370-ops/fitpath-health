import type { FunnelKind } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { conflict, missing } from "./errors";
import { validate } from "./health";

export const savedSteps = [
  "step1",
  "step2",
  "step3",
  "step4",
  "step5",
] as const;

// Run only after business transactions commit. Reconstruct a missed start
// from the original creation time, never from the retry time.
export async function record(id: string, kind: FunnelKind) {
  try {
    await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL statement_timeout = '250ms'`;
        await tx.$executeRaw`
        INSERT INTO funnel_events ("journeyId",kind,"occurredAt")
        SELECT a."journeyId", e.kind, CASE WHEN e.kind='started' THEN a."createdAt" ELSE now() END
        FROM assessments a CROSS JOIN (VALUES ('started'::"FunnelKind"),(${kind}::"FunnelKind")) e(kind)
        WHERE a.id=${id}::uuid AND a."journeyId" IS NOT NULL
          AND a."createdAt" >= now() - interval '30 days'
        ON CONFLICT DO NOTHING`;
      },
      { maxWait: 250, timeout: 800 },
    );
  } catch {
    // Best effort. Do not log request data or Prisma errors.
  }
}

export async function observe(userId: string, id: string, data: unknown) {
  const { kind } = validate(
    z.strictObject({
      kind: z.enum(["restored", "preview", "opened", "closed"]),
    }),
    data,
  );
  const row = await db.assessment.findFirst({
    where: { userId, id },
    select: {
      status: true,
      version: true,
      user: { select: { subscription: { select: { status: true } } } },
    },
  });
  if (!row) missing();
  if (kind === "restored") {
    if (row.status !== "draft" || !row.version) conflict();
  } else if (
    row.status !== "submitted" ||
    (kind !== "closed" && row.user.subscription?.status !== "free")
  )
    conflict();
  await record(id, kind);
  return { ok: true };
}
