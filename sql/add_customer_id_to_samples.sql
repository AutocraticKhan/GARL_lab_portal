-- ============================================================
-- GARL Minerals Lab Portal — Add customer_id column to samples
-- Run this in the Supabase SQL Editor BEFORE deploying the new JS.
-- ============================================================

ALTER TABLE samples ADD COLUMN IF NOT EXISTS customer_id TEXT DEFAULT '';
