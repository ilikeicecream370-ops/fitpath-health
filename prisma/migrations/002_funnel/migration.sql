-- Leave existing assessments outside the new cohort.
ALTER TABLE assessments ADD COLUMN "journeyId" UUID;
ALTER TABLE assessments ALTER COLUMN "journeyId" SET DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX "assessments_journeyId_key" ON assessments ("journeyId");
CREATE TYPE "FunnelKind" AS ENUM (
  'started','step1','step2','step3','step4','step5','restored',
  'submitted','preview','opened','closed','paid'
);
CREATE TABLE funnel_events (
  "journeyId" UUID NOT NULL REFERENCES assessments("journeyId") ON DELETE CASCADE ON UPDATE RESTRICT,
  kind "FunnelKind" NOT NULL,
  "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("journeyId", kind)
);
CREATE INDEX "funnel_events_occurredAt_idx" ON funnel_events ("occurredAt");
