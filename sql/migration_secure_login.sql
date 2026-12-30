-- ============================================================
-- Secure Local Login via pgcrypto RPCs (NO Supabase Auth MAUs)
--
-- Additive & idempotent — safe to run on a live database.
-- Uses PostgreSQL pgcrypto over your existing PostgREST API so
-- passwords are verified server-side with bcrypt and never leave
-- the database. Zero Supabase Auth users/MAUs are consumed.
--
-- Rollout order (zero downtime):
--   1. Run this SQL file in the Supabase SQL Editor.
--   2. Push the updated site (js/supabase.js, js/db.js, js/admin.js)
--      and have users refresh their browser tabs.
--   3. Existing plaintext passwords auto-upgrade to bcrypt on each
--      user's next login.
--   4. (Optional) Bulk-hash all remaining plaintext passwords now
--      using the commented UPDATE at the bottom of this file.
--   5. (Optional, recommended AFTER step 2 & browser refresh)
--      Run the commented REVOKE SELECT (password) at the bottom so
--      the anon key can no longer read even password hashes directly.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ── 1. Verify login server-side (bcrypt + seamless plaintext upgrade) ──
CREATE OR REPLACE FUNCTION public.garl_verify_login(
  p_username TEXT,
  p_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_username TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_password TEXT := COALESCE(p_password, '');
  v_user     RECORD;
  v_stored   TEXT;
  v_valid    BOOLEAN := false;
BEGIN
  IF v_username = '' OR v_password = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid username or password.');
  END IF;

  SELECT id, username, password, role, lab_id, full_name, active
    INTO v_user
    FROM public.users
   WHERE LOWER(username) = v_username
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid username or password.');
  END IF;

  IF NOT COALESCE(v_user.active, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Account is disabled. Contact administrator.');
  END IF;

  v_stored := COALESCE(v_user.password, '');

  -- Dummy marker for Supabase Auth-managed rows — block local login path.
  IF v_stored LIKE 'AUTH#no-login#%' OR v_stored LIKE 'REMOVED_%' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid username or password.');
  END IF;

  -- Check bcrypt hash first; otherwise verify legacy plaintext & auto-upgrade.
  IF v_stored LIKE '$2a$%' OR v_stored LIKE '$2b$%' OR v_stored LIKE '$2x$%' OR v_stored LIKE '$2y$%' THEN
    v_valid := (extensions.crypt(v_password, v_stored) = v_stored);
  ELSE
    v_valid := (v_stored <> '' AND v_stored = v_password);
    IF v_valid THEN
      UPDATE public.users
         SET password = extensions.crypt(v_password, extensions.gen_salt('bf', 10))
       WHERE id = v_user.id;
    END IF;
  END IF;

  IF NOT v_valid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid username or password.');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'role', v_user.role,
      'lab_id', NULLIF(COALESCE(v_user.lab_id, ''), ''),
      'full_name', v_user.full_name
    )
  );
END;
$$;

-- ── 2. Set/reset a local user's password as bcrypt hash server-side ──
CREATE OR REPLACE FUNCTION public.garl_set_user_password(
  p_user_id      TEXT,
  p_new_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_id  TEXT := TRIM(COALESCE(p_user_id, ''));
  v_pw  TEXT := COALESCE(p_new_password, '');
  v_cur TEXT;
BEGIN
  IF v_id = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'User ID is required.');
  END IF;
  IF LENGTH(v_pw) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
  END IF;

  SELECT password INTO v_cur FROM public.users WHERE id = v_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'User not found.');
  END IF;

  IF COALESCE(v_cur, '') LIKE 'AUTH#no-login#%' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Auth-managed accounts must be updated via Supabase Auth.');
  END IF;

  UPDATE public.users
     SET password = extensions.crypt(v_pw, extensions.gen_salt('bf', 10))
   WHERE id = v_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ── 3. Create a local user with a server-side bcrypt hash ──
CREATE OR REPLACE FUNCTION public.garl_create_local_user(
  p_id         TEXT,
  p_username   TEXT,
  p_password   TEXT,
  p_role       TEXT,
  p_lab_id     TEXT,
  p_full_name  TEXT,
  p_created_by TEXT DEFAULT 'system'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_username TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_pw       TEXT := COALESCE(p_password, '');
  v_role     TEXT := TRIM(COALESCE(p_role, ''));
  v_full     TEXT := TRIM(COALESCE(p_full_name, ''));
  v_lab      TEXT := COALESCE(p_lab_id, '');
  v_created  TEXT := COALESCE(NULLIF(TRIM(COALESCE(p_created_by, '')), ''), 'system');
  v_now      TIMESTAMPTZ := NOW();
BEGIN
  IF v_username = '' OR v_full = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Username and full name are required.');
  END IF;
  IF LENGTH(v_pw) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Password must be at least 6 characters.');
  END IF;
  IF v_role NOT IN ('admin', 'receptionist', 'lab_engineer') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid role.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE LOWER(username) = v_username) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Username already exists.');
  END IF;

  INSERT INTO public.users (id, username, password, role, lab_id, full_name, created_by, active, auth_uid, created_at)
  VALUES (
    p_id,
    v_username,
    extensions.crypt(v_pw, extensions.gen_salt('bf', 10)),
    v_role,
    v_lab,
    v_full,
    v_created,
    true,
    '',
    v_now
  );

  RETURN jsonb_build_object(
    'ok', true,
    'user', jsonb_build_object(
      'id', p_id,
      'username', v_username,
      'role', v_role,
      'lab_id', v_lab,
      'full_name', v_full,
      'created_by', v_created,
      'active', true,
      'auth_uid', '',
      'created_at', v_now
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.garl_verify_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.garl_set_user_password(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.garl_create_local_user(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ── 4. OPTIONAL: Hash all existing plaintext passwords immediately ──
-- Uncomment and run after verifying step 1 above:
--
-- UPDATE public.users
--    SET password = extensions.crypt(password, extensions.gen_salt('bf', 10))
--  WHERE password IS NOT NULL
--    AND password <> ''
--    AND password NOT LIKE '$2a$%'
--    AND password NOT LIKE '$2b$%'
--    AND password NOT LIKE '$2x$%'
--    AND password NOT LIKE '$2y$%'
--    AND password NOT LIKE 'AUTH#no-login#%'
--    AND password NOT LIKE 'REMOVED_%';

-- ── 5. OPTIONAL (Recommended AFTER pushing updated JS & refreshing browsers) ──
-- Prevents the anon key from reading even password hashes via PostgREST.
-- Note: Do NOT run this until all users have refreshed to the updated js/db.js
-- and js/supabase.js (older cached tabs run SELECT * FROM users).
--
-- REVOKE SELECT (password) ON TABLE public.users FROM anon, authenticated;
