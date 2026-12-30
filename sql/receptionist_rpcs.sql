-- ============================================================
-- GARL Minerals Lab Portal — Receptionist Dashboard RPCs
-- (Lightweight startup, My Submissions pagination, Sample Lookup
--  server-side search, and All Samples pagination)
--
-- Run this in the Supabase SQL Editor (safe to re-run).
-- All RPCs are read-only, SECURITY INVOKER (respect RLS), and
-- the JS app gracefully falls back if this SQL hasn't been run.
-- ============================================================

-- ── 1. Supporting Indexes ─────────────────────────────────────
CREATE INDEX IF NOT EXISTS samples_collected_by_created_idx
  ON samples (collected_by, created_at DESC);

CREATE INDEX IF NOT EXISTS samples_status_created_idx
  ON samples (status, created_at DESC);

CREATE INDEX IF NOT EXISTS samples_id_desc_idx
  ON samples (id DESC);


-- ── 2. Returned Sample Count RPC (badge count on startup) ─────
CREATE OR REPLACE FUNCTION garl_get_rec_returned_count()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT COUNT(*)::INTEGER
  FROM samples
  WHERE status = 'returned';
$$;


-- ── 3. My Submissions Page RPC (10/page, filter + search) ─────
-- Mirrors getMySubmissionGroups() + renderMySubmissions() in js/receptionist.js:
--   • Groups samples where collected_by = p_collected_by by submissionId
--   • p_filter = 'review' keeps only submissions with >= 1 returned sample
--   • p_search matches submissionId, customer_name, test_name, or ANY sampleId/sampleNumber
--   • Computes exact statusSummary priority: returned > received > assigned > in_progress > completed
--     (archived samples map to 'completed')
CREATE OR REPLACE FUNCTION garl_get_my_submissions_page(
  p_collected_by TEXT,
  p_filter       TEXT DEFAULT 'all',
  p_search       TEXT DEFAULT '',
  p_page         INTEGER DEFAULT 1,
  p_page_size    INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_page      INTEGER := GREATEST(COALESCE(p_page, 1), 1);
  v_page_size INTEGER := LEAST(GREATEST(COALESCE(p_page_size, 10), 1), 100);
  v_offset    INTEGER := (v_page - 1) * v_page_size;
  v_filter    TEXT    := LOWER(TRIM(COALESCE(p_filter, 'all')));
  v_search    TEXT    := TRIM(COALESCE(p_search, ''));
  v_pattern   TEXT    := '';
  v_total     INTEGER := 0;
  v_rows      JSONB   := '[]'::JSONB;
BEGIN
  IF v_search <> '' THEN
    v_pattern := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  WITH my_samples AS (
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
      COALESCE(s.return_reason, '') AS return_reason,
      s.created_at,
      s.completed_at,
      s.archived_at,
      split_part(reverse(COALESCE(NULLIF(s."sampleId", ''), '')), '-', 1) AS rev_seq
    FROM samples s
    WHERE s.collected_by = p_collected_by
  ),
  ranked AS (
    SELECT
      ms.*,
      ROW_NUMBER() OVER (
        PARTITION BY ms.sub_id
        ORDER BY
          CASE WHEN reverse(ms.rev_seq) ~ '^\d+$' THEN 0 ELSE 1 END,
          CASE WHEN reverse(ms.rev_seq) ~ '^\d+$' THEN reverse(ms.rev_seq)::NUMERIC ELSE NULL END NULLS LAST,
          reverse(ms.rev_seq) ASC,
          ms.disp_sample_id ASC
      ) AS rn_asc,
      ROW_NUMBER() OVER (
        PARTITION BY ms.sub_id
        ORDER BY
          CASE WHEN reverse(ms.rev_seq) ~ '^\d+$' THEN 0 ELSE 1 END DESC,
          CASE WHEN reverse(ms.rev_seq) ~ '^\d+$' THEN reverse(ms.rev_seq)::NUMERIC ELSE NULL END DESC NULLS LAST,
          reverse(ms.rev_seq) DESC,
          ms.disp_sample_id DESC
      ) AS rn_desc
    FROM my_samples ms
  ),
  grouped AS (
    SELECT
      r.sub_id AS submission_id,
      COUNT(*)::INTEGER AS sample_count,
      COUNT(*) FILTER (WHERE r.status = 'returned')::INTEGER AS returned_count,
      MIN(r.created_at) AS created_at,
      MAX(COALESCE(r.completed_at, r.archived_at)) AS completed_date,
      (ARRAY_AGG(r.customer_name ORDER BY r.id) FILTER (WHERE r.customer_name <> ''))[1] AS customer_name,
      (ARRAY_AGG(r.lab_id ORDER BY r.id) FILTER (WHERE r.lab_id <> ''))[1] AS lab_id,
      (ARRAY_AGG(r.test_name ORDER BY r.id) FILTER (WHERE r.test_name <> ''))[1] AS test_name,
      MAX(CASE WHEN r.rn_asc = 1 THEN r.disp_sample_id END) AS first_sample_id,
      MAX(CASE WHEN r.rn_desc = 1 THEN r.disp_sample_id END) AS last_sample_id,
      STRING_AGG(DISTINCT r.return_reason, ' · ') FILTER (WHERE r.status = 'returned' AND r.return_reason <> '') AS return_reasons,
      CASE
        WHEN BOOL_OR(r.status = 'returned')    THEN 'returned'
        WHEN BOOL_OR(r.status = 'received')    THEN 'received'
        WHEN BOOL_OR(r.status = 'assigned')    THEN 'assigned'
        WHEN BOOL_OR(r.status = 'in_progress') THEN 'in_progress'
        WHEN BOOL_OR(r.status IN ('completed', 'archived')) THEN 'completed'
        ELSE 'received'
      END AS status_summary,
      BOOL_OR(
        v_search <> '' AND (
          r.sub_id            ILIKE v_pattern ESCAPE '\' OR
          r.customer_name     ILIKE v_pattern ESCAPE '\' OR
          r.test_name         ILIKE v_pattern ESCAPE '\' OR
          r.raw_sample_id     ILIKE v_pattern ESCAPE '\' OR
          r.raw_sample_number ILIKE v_pattern ESCAPE '\'
        )
      ) AS matches_search
    FROM ranked r
    GROUP BY r.sub_id
  ),
  filtered AS (
    SELECT g.*
    FROM grouped g
    WHERE (v_filter <> 'review' OR g.returned_count > 0)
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
  )
  SELECT
    tc.total_count,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'submissionId',  pr.submission_id,
            'customer_name', COALESCE(pr.customer_name, ''),
            'lab_id',        COALESCE(pr.lab_id, ''),
            'test_name',     COALESCE(pr.test_name, ''),
            'sampleCount',   pr.sample_count,
            'firstSampleId', COALESCE(pr.first_sample_id, ''),
            'lastSampleId',  COALESCE(pr.last_sample_id, ''),
            'statusSummary', pr.status_summary,
            'hasReturned',   (pr.returned_count > 0),
            'returnedCount', pr.returned_count,
            'returnReasons', COALESCE(pr.return_reasons, ''),
            'created_at',    pr.created_at,
            'completedDate', pr.completed_date
          )
          ORDER BY pr.created_at DESC NULLS LAST, pr.submission_id DESC
        )
        FROM page_rows pr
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


-- ── 4. Sample Lookup Server-Side Search RPC (max 10 matches) ──
-- Mirrors renderLookup() in js/receptionist.js, including selectedElements
-- search and joined report_number.
CREATE OR REPLACE FUNCTION garl_search_samples_lookup(
  p_query TEXT,
  p_limit INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_query   TEXT    := TRIM(COALESCE(p_query, ''));
  v_limit   INTEGER := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);
  v_pattern TEXT;
  v_rows    JSONB   := '[]'::JSONB;
BEGIN
  IF v_query = '' THEN
    RETURN '[]'::JSONB;
  END IF;

  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(s) || jsonb_build_object('report_number', rpt.report_number)
      ORDER BY s.created_at DESC NULLS LAST, s.id DESC
    ),
    '[]'::JSONB
  )
  INTO v_rows
  FROM (
    SELECT *
    FROM samples s
    WHERE COALESCE(s."sampleId", '')        ILIKE v_pattern ESCAPE '\'
       OR COALESCE(s."submissionId", '')    ILIKE v_pattern ESCAPE '\'
       OR COALESCE(s."sampleName", '')      ILIKE v_pattern ESCAPE '\'
       OR COALESCE(s.customer_name, '')     ILIKE v_pattern ESCAPE '\'
       OR COALESCE(s.customer_contact, '')  ILIKE v_pattern ESCAPE '\'
       OR COALESCE(s.cnic, '')              ILIKE v_pattern ESCAPE '\'
       OR COALESCE(s.id, '')                ILIKE v_pattern ESCAPE '\'
       OR COALESCE(s."selectedElements"::text, '') ILIKE v_pattern ESCAPE '\'
    ORDER BY s.created_at DESC NULLS LAST, s.id DESC
    LIMIT v_limit
  ) s
  LEFT JOIN LATERAL (
    SELECT r.report_number
    FROM reports r
    WHERE r.sample_id = s.id
      AND NULLIF(r.report_number, '') IS NOT NULL
    ORDER BY r.created_at DESC NULLS LAST
    LIMIT 1
  ) rpt ON true;

  RETURN v_rows;
END;
$$;


-- ── 5. All Samples Page RPC (10/page, optional status filter) ─
-- Keeps the All Samples tab working without downloading the full
-- samples table after lightweight startup.
CREATE OR REPLACE FUNCTION garl_get_rec_samples_page(
  p_status    TEXT DEFAULT '',
  p_page      INTEGER DEFAULT 1,
  p_page_size INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_page       INTEGER := GREATEST(COALESCE(p_page, 1), 1);
  v_page_size  INTEGER := LEAST(GREATEST(COALESCE(p_page_size, 10), 1), 100);
  v_offset     INTEGER := (v_page - 1) * v_page_size;
  v_status     TEXT    := TRIM(COALESCE(p_status, ''));
  v_all_total  INTEGER := 0;
  v_total      INTEGER := 0;
  v_rows       JSONB   := '[]'::JSONB;
BEGIN
  SELECT COUNT(*)::INTEGER INTO v_all_total FROM samples;

  IF v_status = '' THEN
    v_total := v_all_total;
  ELSE
    SELECT COUNT(*)::INTEGER INTO v_total FROM samples WHERE status = v_status;
  END IF;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(s) ORDER BY s.id DESC),
    '[]'::JSONB
  )
  INTO v_rows
  FROM (
    SELECT *
    FROM samples
    WHERE (v_status = '' OR status = v_status)
    ORDER BY id DESC
    LIMIT v_page_size
    OFFSET v_offset
  ) s;

  RETURN jsonb_build_object(
    'rows',        COALESCE(v_rows, '[]'::JSONB),
    'total_count', COALESCE(v_total, 0),
    'all_total',   COALESCE(v_all_total, 0),
    'page',        v_page,
    'page_size',   v_page_size
  );
END;
$$;

GRANT EXECUTE ON FUNCTION garl_get_rec_returned_count() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION garl_get_my_submissions_page(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION garl_search_samples_lookup(TEXT, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION garl_get_rec_samples_page(TEXT, INTEGER, INTEGER) TO anon, authenticated;
