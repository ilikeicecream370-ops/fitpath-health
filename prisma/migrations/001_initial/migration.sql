-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Goal" AS ENUM ('lose', 'maintain');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('female', 'male');

-- CreateEnum
CREATE TYPE "Status" AS ENUM ('draft', 'submitted');

-- CreateEnum
CREATE TYPE "Membership" AS ENUM ('free', 'active');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "digest" CHAR(64) NOT NULL,
    "userId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "revokedAt" TIMESTAMPTZ,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "status" "Status" NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 0,
    "goal" "Goal",
    "sex" "Sex",
    "age" INTEGER,
    "height" DECIMAL(4,1),
    "weight" DECIMAL(4,1),
    "target" DECIMAL(4,1),
    "days" INTEGER,
    "lastKey" UUID,
    "lastDigest" CHAR(64),

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "bmi" DECIMAL(5,1) NOT NULL,
    "calories" INTEGER NOT NULL,
    "targetDate" DATE NOT NULL,
    "curve" JSONB NOT NULL,
    "algorithm" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "userId" UUID NOT NULL,
    "subscription_status" "Membership" NOT NULL DEFAULT 'free',
    "activatedAt" TIMESTAMPTZ,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "processedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result" "Membership" NOT NULL,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

-- CreateIndex
CREATE INDEX "assessments_userId_createdAt_idx" ON "assessments"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "reports_assessmentId_key" ON "reports"("assessmentId");

-- CreateIndex
CREATE INDEX "payment_events_userId_idx" ON "payment_events"("userId");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Business invariants beyond Prisma's declarative schema.
CREATE UNIQUE INDEX one_draft_per_user ON assessments ("userId") WHERE status='draft';
ALTER TABLE assessments ADD CONSTRAINT valid_answers CHECK (
  version >= 0 AND age BETWEEN 20 AND 78 AND days BETWEEN 0 AND 7
  AND height BETWEEN 100 AND 250 AND weight BETWEEN 30 AND 300
  AND target BETWEEN 30 AND 300
  AND ((goal='maintain' AND target=weight)
    OR (goal='lose' AND target<weight AND target*10000>=18.5*height*height))
);
ALTER TABLE assessments ADD CONSTRAINT submitted_complete CHECK (
  status='draft' OR num_nonnulls(goal,sex,age,height,weight,target,days)=7
);
ALTER TABLE subscriptions ADD CONSTRAINT activation_consistent CHECK (
  (subscription_status='active') = ("activatedAt" IS NOT NULL)
);
ALTER TABLE reports ADD CONSTRAINT report_values CHECK (
  bmi > 0 AND calories > 0 AND jsonb_typeof(curve)='array'
);
