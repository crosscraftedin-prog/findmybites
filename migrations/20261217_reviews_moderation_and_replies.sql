-- ============================================================================
-- FindMyBites — Reviews Moderation, Verified Order References & Vendor Replies
-- ============================================================================
-- Additive, idempotent migration for Supabase SQL Editor.
-- Safe to run once (or re-run safely). Does NOT drop or delete any data.
-- Note: The application works both BEFORE and AFTER running this migration.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SECTION 1: READ-ONLY PREVIEW (Run first to inspect current state)
-- ----------------------------------------------------------------------------
SELECT
  id,
  vendor_id,
  author_name,
  rating,
  LEFT(comment, 80) AS comment_preview,
  created_at
FROM public.reviews
ORDER BY created_at DESC
LIMIT 25;

SELECT
  slug,
  name,
  rating,
  review_count
FROM public.vendors
WHERE rating <> 0 OR review_count <> 0
ORDER BY review_count DESC;

-- ----------------------------------------------------------------------------
-- SECTION 2: ADDITIVE MIGRATION (Wrap in transaction)
-- ----------------------------------------------------------------------------
BEGIN;

-- 1. Add moderation, order verification, and vendor reply columns to reviews
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS order_reference TEXT,
  ADD COLUMN IF NOT EXISTS verification_source TEXT,
  ADD COLUMN IF NOT EXISTS moderation_reason TEXT,
  ADD COLUMN IF NOT EXISTS moderated_by TEXT,
  ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS vendor_reply TEXT,
  ADD COLUMN IF NOT EXISTS vendor_replied_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS vendor_replied_by TEXT;

-- 2. Prevent duplicate reviews for the same (vendor_id, order_reference)
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_unique_vendor_order_ref
  ON public.reviews (vendor_id, LOWER(order_reference))
  WHERE order_reference IS NOT NULL AND status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_reviews_vendor_status
  ON public.reviews (vendor_id, status, created_at DESC);

-- 3. Ensure new vendors default to rating = 0 (not fake 5.0) until approved reviews exist
ALTER TABLE public.vendors
  ALTER COLUMN rating SET DEFAULT 0;

UPDATE public.vendors
SET rating = 0
WHERE review_count = 0 AND rating <> 0;

COMMIT;

-- ----------------------------------------------------------------------------
-- SECTION 3: VERIFICATION QUERIES
-- ----------------------------------------------------------------------------
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'reviews'
ORDER BY ordinal_position;

SELECT slug, name, rating, review_count
FROM public.vendors
ORDER BY review_count DESC, slug ASC;

-- ----------------------------------------------------------------------------
-- ROLLBACK NOTES (only if ever needed; preserves all review rows):
--   DROP INDEX IF EXISTS public.idx_reviews_unique_vendor_order_ref;
--   DROP INDEX IF EXISTS public.idx_reviews_vendor_status;
-- ============================================================================
