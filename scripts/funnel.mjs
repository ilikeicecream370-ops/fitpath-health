import { PrismaClient } from "@prisma/client";

function rate(n, d) {
  return d ? Math.round((10000 * n) / d) / 100 : null;
}

const db = new PrismaClient({ log: [] });
try {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    url.searchParams.has("host")
  )
    throw Error();
  const rows = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return tx.$queryRaw`
      WITH journeys AS (
        SELECT array_agg(e.kind ORDER BY e.kind) AS kinds
        FROM funnel_events s JOIN funnel_events e USING ("journeyId")
        WHERE s.kind='started' AND s."occurredAt" >= now() - interval '30 days'
        GROUP BY s."journeyId"
      )
      SELECT kinds::text[] AS events, count(*)::int AS n FROM journeys GROUP BY kinds`;
  });
  const count = (...names) =>
    rows.reduce(
      (sum, { events, n }) =>
        sum + (names.every((name) => events.includes(name)) ? n : 0),
      0,
    );
  const started = count(),
    submitted = count("submitted"),
    preview = count("preview");
  const steps = [];
  const reached = ["started"];
  for (let i = 1; i <= 5; i++) {
    const entered = count(...reached);
    reached.push("step" + i);
    const saved = count(...reached);
    steps.push({
      step: i,
      entered,
      saved,
      dropoffPct: rate(entered - saved, entered),
    });
  }
  console.log(
    JSON.stringify(
      {
        windowDays: 30,
        started,
        steps,
        submitted,
        completionPct: rate(submitted, started),
        restored: count("restored"),
        preview,
        opened: count("opened"),
        closed: count("closed"),
        paid: count("paid"),
        paidWithPreview: count("paid", "preview"),
        paymentConversionPct: rate(count("paid", "preview"), preview),
      },
      null,
      2,
    ),
  );
} catch {
  console.error("汇总失败，请检查本地 PostgreSQL 连接、只读权限和迁移状态。");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
