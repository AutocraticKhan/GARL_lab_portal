-- ============================================================
-- GARL Minerals Lab Portal — Lab Engineer Pagination, Search
-- & Low-API-Call RPCs + Supporting Indexes
--
-- Run this in the Supabase SQL Editor (safe to re-run).
-- All RPCs are read-only, SECURITY INVOKER (respect RLS), and
-- the JS app gracefully falls back if this SQL hasn't been run.
-- ============================================================

-- ── 1. Supporting Indexes ─────────────────────────────────────
CREATE INDEX IF NOT EXISTS samples_lab_status_submission_idx
  ON samples (lab_id, status, "submissionId");

CREATE INDEX IF NOT EXISTS samples_submission_id_idx
  ON samples ("submissionId");

CREATE INDEX IF NOT EXISTS reports_sample_id_idx
  ON reports (sample_id);

CREATE INDEX IF NOT EXISTS events_sample_id_idx
  ON events (sample_id);

DO $$
BEGIN
  IF to_regclass('public.saved_reports') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS saved_reports_submission_id_idx
      ON saved_reports (submission_id);
    CREATE INDEX IF NOT EXISTS saved_reports_lab_id_idx
      ON saved_reports (lab_id);
  END IF;

  IF to_regclass('public.saved_mu_reports') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS saved_mu_reports_submission_id_idx
      ON saved_mu_reports (submission_id);
  END IF;

  IF to_regclass('public.mu_sample_masses') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS mu_sample_masses_submission_id_idx
      ON mu_sample_masses (submission_id);
  END IF;
END $$;


-- ── 2. Lab Sample Stats RPC (Phase 2 initial load) ────────────
-- Exact match to renderLabStats() in js/lab-engineer.js:
--   total       = all samples for lab_id
--   assigned    = status IN ('received','assigned','in_progress')
--   in_progress = status = 'in_progress'
--   done        = status IN ('completed','archived')
--   returned    = status = 'returned'
CREATE OR REPLACE FUNCTION garl_get_lab_sample_stats(p_lab_id TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT jsonb_build_object(
    'total',       COUNT(*)::INTEGER,
    'assigned',    COUNT(*) FILTER (WHERE status IN ('received', 'assigned', 'in_progress'))::INTEGER,
    'in_progress', COUNT(*) FILTER (WHERE status = 'in_progress')::INTEGER,
    'done',        COUNT(*) FILTER (WHERE status IN ('completed', 'archived'))::INTEGER,
    'returned',    COUNT(*) FILTER (WHERE status = 'returned')::INTEGER
  )
  FROM samples
  WHERE lab_id = p_lab_id;
$$;


-- ── 3. Lab Active Samples RPC (Phase 2 initial load) ──────────
-- Returns all samples belonging to submissions in p_lab_id that
-- still have at least one active/returned sample, so the Assigned
-- and Returned tabs always show exact submission counts, ranges,
-- and statuses without downloading completed submission history.
-- Standalone rows (null/empty submissionId) are only included when
-- their own status is active or returned.
CREATE OR REPLACE FUNCTION garl_get_lab_active_samples(p_lab_id TEXT)
RETURNS SETOF samples
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH active_subs AS (
    SELECT DISTINCT s."submissionId" AS sub_id
    FROM samples s
    WHERE s.lab_id = p_lab_id
      AND NULLIF(s."submissionId", '') IS NOT NULL
      AND s.status IN ('received', 'assigned', 'in_progress', 'returned')
  )
  SELECT s.*
  FROM samples s
  WHERE s.lab_id = p_lab_id
    AND (
      (NULLIF(s."submissionId", '') IS NOT NULL AND s."submissionId" IN (SELECT sub_id FROM active_subs))
      OR (NULLIF(s."submissionId", '') IS NULL AND s.status IN ('received', 'assigned', 'in_progress', 'returned'))
    )
  ORDER BY s.id ASC;
$$;


-- ── 4. Completed Submissions Page RPC (Phase 1 pagination & search)
-- Exact match to renderCompletedReports() in js/lab-engineer.js:
--   • Groups lab samples by COALESCE(NULLIF("submissionId", ''), 'standalone')
--   • Keeps ONLY submissions where ALL samples have status IN ('completed', 'archived')
--   • Search matches submissionId, customer_name, test_name, or ANY sampleId/sampleNumber
--     inside the submission (case-insensitive, literal % / _ / \ escaped)
--   • Sorts by earliest submission created_at DESC, then submissionId DESC
--   • Joins distinct report_number values from reports
CREATE OR REPLACE FUNCTION garl_get_completed_submissions_page(
  p_lab_id    TEXT,
  p_search    TEXT DEFAULT '',
  p_page      INTEGER DEFAULT 1,
  p_page_size INTEGER DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_page      INTEGER := GREATEST(COALESCE(p_page, 1), 1);
  v_page_size INTEGER := LEAST(GREATEST(COALESCE(p_page_size, 20), 1), 100);
  v_offset    INTEGER := (v_page - 1) * v_page_size;
  v_search    TEXT    := TRIM(COALESCE(p_search, ''));
  v_pattern   TEXT    := '';
  v_total     INTEGER := 0;
  v_rows      JSONB   := '[]'::JSONB;
BEGIN
  IF v_search <> '' THEN
    v_pattern := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  WITH lab_samples AS (
    SELECT
      s.id,
      COALESCE(NULLIF(s."submissionId", ''), 'standalone') AS sub_id,
      COALESCE(NULLIF(s."sampleId", ''), NULLIF(s."sampleNumber", ''), '') AS disp_sample_id,
      COALESCE(s."sampleId", '') AS raw_sample_id,
      COALESCE(s."sampleNumber", '') AS raw_sample_number,
      COALESCE(s.customer_name, '') AS customer_name,
      COALESCE(s.lab_id, '') AS lab_id,
      COALESCE(s.test_name, '') AS test_name,
      s.status,
      s.created_at,
      s.completed_at,
      s.archived_at,
      -- Numeric-aware trailing sequence extraction (mirrors localeCompare numeric:true)
      split_part(reverse(COALESCE(NULLIF(s."sampleId", ''), '')), '-', 1) AS rev_seq
    FROM samples s
    WHERE s.lab_id = p_lab_id
  ),
  ranked_samples AS (
    SELECT
      ls.*,
      ROW_NUMBER() OVER (
        PARTITION BY ls.sub_id
        ORDER BY
          CASE WHEN reverse(ls.rev_seq) ~ '^\d+$' THEN 0 ELSE 1 END,
          CASE WHEN reverse(ls.rev_seq) ~ '^\d+$' THEN reverse(ls.rev_seq)::NUMERIC ELSE NULL END NULLS LAST,
          reverse(ls.rev_seq) ASC,
          ls.disp_sample_id ASC
      ) AS rn_asc,
      ROW_NUMBER() OVER (
        PARTITION BY ls.sub_id
        ORDER BY
          CASE WHEN reverse(ls.rev_seq) ~ '^\d+$' THEN 0 ELSE 1 END DESC,
          CASE WHEN reverse(ls.rev_seq) ~ '^\d+$' THEN reverse(ls.rev_seq)::NUMERIC ELSE NULL END DESC NULLS LAST,
          reverse(ls.rev_seq) DESC,
          ls.disp_sample_id DESC
      ) AS rn_desc
    FROM lab_samples ls
  ),
  grouped AS (
    SELECT
      rs.sub_id AS submission_id,
      COUNT(*)::INTEGER AS sample_count,
      COUNT(*) FILTER (WHERE rs.status = 'archived')::INTEGER AS archived_count,
      BOOL_AND(rs.status IN ('completed', 'archived')) AS all_done,
      MIN(rs.created_at) AS created_at,
      MAX(COALESCE(rs.completed_at, rs.archived_at)) AS completed_at_max,
      (ARRAY_AGG(rs.customer_name ORDER BY rs.id) FILTER (WHERE rs.customer_name <> ''))[1] AS customer_name,
      (ARRAY_AGG(rs.test_name ORDER BY rs.id) FILTER (WHERE rs.test_name <> ''))[1] AS test_name,
      MAX(rs.lab_id) AS lab_id,
      MAX(CASE WHEN rs.rn_asc = 1 THEN rs.disp_sample_id END) AS first_sample_id,
      MAX(CASE WHEN rs.rn_desc = 1 THEN rs.disp_sample_id END) AS last_sample_id,
      BOOL_OR(
        v_search <> '' AND (
          rs.sub_id            ILIKE v_pattern ESCAPE '\' OR
          rs.customer_name     ILIKE v_pattern ESCAPE '\' OR
          rs.test_name         ILIKE v_pattern ESCAPE '\' OR
          rs.raw_sample_id     ILIKE v_pattern ESCAPE '\' OR
          rs.raw_sample_number ILIKE v_pattern ESCAPE '\'
        )
      ) AS matches_search
    FROM ranked_samples rs
    GROUP BY rs.sub_id
  ),
  filtered AS (
    SELECT g.*
    FROM grouped g
    WHERE g.sample_count > 0
      AND g.all_done = true
      AND (v_search = '' OR g.matches_search = true)
  ),
  total_cte AS (
    SELECT COUNT(*)::INTEGER AS total_count FROM filtered
  ),
  page_rows AS (
    SELECT f.*
    FROM filtered f
    ORDER BY f.created_at DESC NULLS LAST, f.submission_id DESC
    LIMIT v_page_size
    OFFSET v_offset
  ),
  report_agg AS (
    SELECT
      pr.submission_id,
      STRING_AGG(DISTINCT r.report_number, ', ' ORDER BY r.report_number) AS report_numbers
    FROM page_rows pr
    JOIN samples s
      ON COALESCE(NULLIF(s."submissionId", ''), 'standalone') = pr.submission_id
     AND s.lab_id = p_lab_id
    JOIN reports r
      ON r.sample_id = s.id
     AND NULLIF(r.report_number, '') IS NOT NULL
    GROUP BY pr.submission_id
  )
  SELECT
    tc.total_count,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'submissionId',  pr.submission_id,
            'customer_name', COALESCE(pr.customer_name, ''),
            'lab_id',        COALESCE(pr.lab_id, p_lab_id),
            'test_name',     COALESCE(pr.test_name, ''),
            'sampleCount',   pr.sample_count,
            'firstSampleId', COALESCE(pr.first_sample_id, ''),
            'lastSampleId',  COALESCE(pr.last_sample_id, ''),
            'statusSummary', 'completed',
            'hasArchived',   (pr.archived_count > 0),
            'archivedCount', pr.archived_count,
            'created_at',    pr.created_at,
            'completedDate', COALESCE(pr.completed_at_max, pr.created_at),
            'reportNumbers', COALESCE(ra.report_numbers, '')
          )
          ORDER BY pr.created_at DESC NULLS LAST, pr.submission_id DESC
        )
        FROM page_rows pr
        LEFT JOIN report_agg ra ON ra.submission_id = pr.submission_id
      ),
      '[]'::JSONB
    )
  INTO v_total, v_rows
  FROM total_cte tc;

  RETURN jsonb_build_object(
    'rows',        COALESCE(v_rows, '[]'::JSONB),
    'total_count', COALESCE(v_total, 0),
    'page',        v_page,
    'page_size',   v_page_size
  );
END;
$$;

-- Allow anon and authenticated roles (matches existing RLS setup)
GRANT EXECUTE ON FUNCTION garl_get_lab_sample_stats(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION garl_get_lab_active_samples(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION garl_get_completed_submissions_page(TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated;
