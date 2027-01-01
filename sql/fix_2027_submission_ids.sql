-- ============================================================
-- One-time repair for 2027 submissions (1001..1005)
-- Run in the Supabase SQL Editor (safe & idempotent to re-run).
--
-- What this fixes:
--   • Moves the 5 submissions created on 2027-01-01 from bare
--     "1001".."1005" to year-scoped "27-1001".."27-1005".
--   • Unmerges 2027's XRD submissions 1003 & 1004 from 2026's
--     EDX 1003 (26-06-EDX-1003-001) and AAS 1004 (26-06-AAS-1004-001/002)
--     so they immediately reappear at the top of My Submissions.
--   • Restores the overwritten 2026 metadata in `submissions` for
--     "1003" and "1004".
--   • Does NOT touch any 2026 sample rows.
-- ============================================================

BEGIN;

-- 1. Create year-scoped submission rows for 2027 (1001..1005)
INSERT INTO submissions ("submissionId", date, "labCode", "sampleCount", "createdAt")
SELECT
  '27-' || s."submissionId",
  s.date,
  s."labCode",
  s."sampleCount",
  s."createdAt"
FROM submissions s
WHERE s."submissionId" IN ('1001', '1002', '1003', '1004', '1005')
  AND s.date LIKE '2027-%'
ON CONFLICT ("submissionId") DO NOTHING;

-- 2. Re-link ONLY the 2027 sample rows to their year-scoped submissionId
UPDATE samples
SET "submissionId" = '27-' || "submissionId"
WHERE "submissionId" IN ('1001', '1002', '1003', '1004', '1005')
  AND "sampleId" LIKE '27-%';

-- 3. Restore overwritten 2026 submission metadata for 1003 and 1004
UPDATE submissions
SET
  date = '2026-06-22',
  "labCode" = 'EDX',
  "sampleCount" = (
    SELECT COUNT(*)::INTEGER FROM samples
    WHERE "submissionId" = '1003' AND "sampleId" LIKE '26-%'
  ),
  "createdAt" = (
    SELECT MIN(created_at) FROM samples
    WHERE "submissionId" = '1003' AND "sampleId" LIKE '26-%'
  )
WHERE "submissionId" = '1003'
  AND date LIKE '2027-%';

UPDATE submissions
SET
  date = '2026-06-22',
  "labCode" = 'AAS',
  "sampleCount" = (
    SELECT COUNT(*)::INTEGER FROM samples
    WHERE "submissionId" = '1004' AND "sampleId" LIKE '26-%'
  ),
  "createdAt" = (
    SELECT MIN(created_at) FROM samples
    WHERE "submissionId" = '1004' AND "sampleId" LIKE '26-%'
  )
WHERE "submissionId" = '1004'
  AND date LIKE '2027-%';

-- 4. Clean up orphaned 2027-only bare rows (1001, 1002, 1005) if no 2026 samples reference them
DELETE FROM submissions s
WHERE s."submissionId" IN ('1001', '1002', '1005')
  AND s.date LIKE '2027-%'
  AND NOT EXISTS (
    SELECT 1 FROM samples smp WHERE smp."submissionId" = s."submissionId"
  );

COMMIT;

-- ── Optional: Verify result ──────────────────────────────────
-- SELECT "submissionId", "sampleId", status, created_at
-- FROM samples
-- WHERE "sampleId" LIKE '27-%'
--    OR "submissionId" IN ('1003', '1004')
-- ORDER BY "submissionId", created_at;

-- ── Optional (ONLY if physical labels for 27-01-WDX-1290-* have NOT been printed) ──
-- Submission 27-1001 got sampleId 27-01-WDX-1290-001/002 because of the
-- year-rollover ordering bug. Keep them as-is if labels are already printed.
-- If you want to rename them to match 27-1001 (no reports reference them yet):
-- BEGIN;
-- UPDATE samples
-- SET id = REPLACE(id, '27-01-WDX-1290-', '27-01-WDX-1001-'),
--     "sampleId" = REPLACE("sampleId", '27-01-WDX-1290-', '27-01-WDX-1001-'),
--     "sampleName" = REPLACE("sampleName", '27-01-WDX-1290-', '27-01-WDX-1001-')
-- WHERE "submissionId" = '27-1001' AND "sampleId" LIKE '27-01-WDX-1290-%';
-- UPDATE events
-- SET sample_id = REPLACE(sample_id, '27-01-WDX-1290-', '27-01-WDX-1001-'),
--     note = REPLACE(note, '27-01-WDX-1290-', '27-01-WDX-1001-')
-- WHERE sample_id LIKE '27-01-WDX-1290-%';
-- COMMIT;
