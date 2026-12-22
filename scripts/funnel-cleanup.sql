-- Run as a separate maintenance operation. Never invoked by the summary.
BEGIN;
SET LOCAL lock_timeout = '2s';
DELETE FROM funnel_events e USING assessments a
WHERE a."journeyId" = e."journeyId"
  AND a."createdAt" < now() - interval '30 days';
UPDATE assessments SET "journeyId" = NULL
WHERE "journeyId" IS NOT NULL AND "createdAt" < now() - interval '30 days';
COMMIT;
