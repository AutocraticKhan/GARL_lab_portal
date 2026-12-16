-- ============================================================
-- STANDALONE SQL: Create sample_instrument_usage table in Supabase
-- Copy and paste this into Supabase SQL Editor and Run
-- (Run this BEFORE deploying the instrument completion tracking JS.)
-- ============================================================
-- Tracks WHICH logged-in user marked each sample Complete (machine /
-- instrument analysis) and whether a saved report existed at the time
-- of completion:
--   * completed_with_report = true  → saved report existed for the
--       submission when completed; ONLY the analyst who first
--       completed it (analyst_id) can reopen it.
--   * completed_with_report = false → user confirmed completing
--       without a saved report; ANY analyst in the lab may reopen it.
--   * status = 'completed'          → active instrument completion
--   * status = 'reopened'           → sample was reopened for reanalysis
-- ============================================================

CREATE TABLE IF NOT EXISTS sample_instrument_usage (
  id TEXT PRIMARY KEY,                          -- client: generateId('ins')
  sample_id TEXT NOT NULL UNIQUE REFERENCES samples(id) ON DELETE CASCADE,
  submission_id TEXT NOT NULL,                  -- full submission ID e.g. "26-07-AAS-1041"
  lab_id TEXT DEFAULT '',                       -- labs.id of the analyst's current lab
  analyst_id TEXT NOT NULL,                     -- users.id of the logged-in user who marked complete
  analyst_name TEXT NOT NULL,                   -- users.full_name snapshot at completion time
  instrument TEXT DEFAULT '',                   -- lab/instrument name snapshot e.g. "AAS"
  completed_with_report BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'completed'
         CHECK (status IN ('completed', 'reopened')),
  completed_at TIMESTAMPTZ DEFAULT NOW(),       -- when the sample was marked complete
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Lookup indexes: fetch a submission's, analyst's, or lab's instrument completions
CREATE INDEX IF NOT EXISTS sample_instrument_usage_submission_id_idx
  ON sample_instrument_usage (submission_id);
CREATE INDEX IF NOT EXISTS sample_instrument_usage_analyst_id_idx
  ON sample_instrument_usage (analyst_id);
CREATE INDEX IF NOT EXISTS sample_instrument_usage_lab_id_idx
  ON sample_instrument_usage (lab_id);

-- Enable Row Level Security
ALTER TABLE sample_instrument_usage ENABLE ROW LEVEL SECURITY;

-- Allow public access (matching existing tables, since we use anon key)
DROP POLICY IF EXISTS "Allow public all sample_instrument_usage" ON sample_instrument_usage;
CREATE POLICY "Allow public all sample_instrument_usage"
  ON sample_instrument_usage FOR ALL USING (true);

-- ============================================================
-- Server-side guard (mirrors prevent_analyst_reassign):
-- When a sample was completed WITH a saved report, an UPDATE
-- can never reassign analyst_id / analyst_name to another user.
-- Completions without a saved report remain reopenable/claimable
-- by any analyst. Idempotent — safe to re-run.
-- ============================================================
CREATE OR REPLACE FUNCTION prevent_instrument_analyst_reassign()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.completed_with_report = true AND OLD.status = 'completed' AND (
       NEW.sample_id    IS DISTINCT FROM OLD.sample_id    OR
       NEW.analyst_id   IS DISTINCT FROM OLD.analyst_id   OR
       NEW.analyst_name IS DISTINCT FROM OLD.analyst_name
     ) THEN
    RAISE EXCEPTION
      'sample % was completed with a saved report by % (%); analyst cannot be changed',
      OLD.sample_id, OLD.analyst_name, OLD.analyst_id;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sample_instrument_usage_no_reassign ON sample_instrument_usage;
CREATE TRIGGER sample_instrument_usage_no_reassign
  BEFORE UPDATE ON sample_instrument_usage
  FOR EACH ROW EXECUTE FUNCTION prevent_instrument_analyst_reassign();
