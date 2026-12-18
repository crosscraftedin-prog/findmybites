-- ============================================================================
-- Migration: 20261217_normalize_vendor_locations_and_recategorize.sql
-- Purpose:
--   1. Fix stored location typos ("Sesunderabad" -> "Secunderabad") and
--      inconsistent casing ("hafeezpet" -> "Hafeezpet", Title Case with
--      preserved acronyms like KPHB / HITEC / ECIL / LB) in `vendors`.
--   2. Fix broken/dangling `seo_title` strings (e.g. ending in " in | FindMyBites")
--      and typo occurrences in `seo_title`, `seo_description`, `seo_keywords`,
--      `area`, `city`, `state`, and `service_areas`.
--   3. Recategorize savory-only biryani cloud kitchen `mani-s-kitchen-hyderabad`
--      from "Home Bakers & Cloud Kitchens" into "Home Food & Cloud Kitchens"
--      so it no longer appears on cake/baker directory pages.
--
-- Safety & Rollback:
--   - Completely idempotent (safe to re-run; only updates rows that match).
--   - Run SECTION 1 (Preview SELECTs) first in the Supabase SQL Editor to verify
--     exact rows before running SECTION 2 (Transaction).
--   - Before running SECTION 2, snapshot affected rows if you want instant rollback:
--       CREATE TABLE IF NOT EXISTS _backup_vendors_20261217 AS
--       SELECT * FROM public.vendors;
--   - Rollback (if backup table created):
--       UPDATE public.vendors v
--       SET area = b.area, city = b.city, state = b.state,
--           category = b.category, service_areas = b.service_areas,
--           seo_title = b.seo_title, seo_description = b.seo_description,
--           seo_keywords = b.seo_keywords
--       FROM _backup_vendors_20261217 b
--       WHERE v.id = b.id;
-- ============================================================================

-- ============================================================================
-- SECTION 1: READ-ONLY PREVIEW (run this first to inspect affected rows)
-- ============================================================================

-- 1A. Vendors with location typos, lowercase area/city, or broken SEO titles
SELECT
  id,
  slug,
  name,
  category,
  area,
  city,
  state,
  service_areas,
  seo_title
FROM public.vendors
WHERE
  COALESCE(area, '') ~* 'sesunderabad|secunderbad|hyderbad|hydrabad|gachibowili'
  OR COALESCE(city, '') ~* 'sesunderabad|secunderbad|hyderbad|hydrabad'
  OR COALESCE(seo_title, '') ~* 'sesunderabad|secunderbad|\bin\s*\|\s*(FindMyBites|PimpMyParty)'
  OR COALESCE(seo_description, '') ~* 'sesunderabad|secunderbad'
  OR COALESCE(seo_keywords, '') ~* 'sesunderabad|secunderbad'
  OR (area IS NOT NULL AND area <> '' AND area = lower(area))
  OR (city IS NOT NULL AND city <> '' AND city = lower(city))
  OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(service_areas) = 'array' THEN service_areas ELSE '[]'::jsonb END
    ) AS sa
    WHERE sa ~* 'sesunderabad|secunderbad|hyderbad|hydrabad'
       OR (sa <> '' AND sa = lower(sa))
  )
  OR slug = 'mani-s-kitchen-hyderabad';

-- 1B. Check whether any bookings or event_requests also hold typo city strings
SELECT id, vendor_city AS city
FROM public.bookings
WHERE COALESCE(vendor_city, '') ~* 'sesunderabad|secunderbad|hyderbad|hydrabad'
   OR (vendor_city IS NOT NULL AND vendor_city <> '' AND vendor_city = lower(vendor_city))
LIMIT 50;

SELECT id, city
FROM public.event_requests
WHERE COALESCE(city, '') ~* 'sesunderabad|secunderbad|hyderbad|hydrabad'
   OR (city IS NOT NULL AND city <> '' AND city = lower(city))
LIMIT 50;


-- ============================================================================
-- SECTION 2: IDEMPOTENT DATA CLEANUP TRANSACTION
-- ============================================================================

BEGIN;

-- Temporary helper function (dropped at end of transaction) to normalize a single location string
CREATE OR REPLACE FUNCTION pg_temp.normalize_location_text(raw_val text)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  cleaned text;
BEGIN
  IF raw_val IS NULL OR btrim(raw_val) = '' THEN
    RETURN raw_val;
  END IF;

  cleaned := regexp_replace(btrim(raw_val), '\s+', ' ', 'g');

  -- Fix known city/locality typos (case-insensitive)
  cleaned := regexp_replace(cleaned, '\msesunderabad\M', 'Secunderabad', 'gi');
  cleaned := regexp_replace(cleaned, '\msecunderbad\M', 'Secunderabad', 'gi');
  cleaned := regexp_replace(cleaned, '\msecunderabd\M', 'Secunderabad', 'gi');
  cleaned := regexp_replace(cleaned, '\mhyderbad\M', 'Hyderabad', 'gi');
  cleaned := regexp_replace(cleaned, '\mhydrabad\M', 'Hyderabad', 'gi');
  cleaned := regexp_replace(cleaned, '\mgachibowili\M', 'Gachibowli', 'gi');
  cleaned := regexp_replace(cleaned, '\mkukkatpally\M', 'Kukatpally', 'gi');
  cleaned := regexp_replace(cleaned, '\mmadhapoor\M', 'Madhapur', 'gi');
  cleaned := regexp_replace(cleaned, '\mhafeezpet\M', 'Hafeezpet', 'gi');

  -- If the whole string is lowercase (e.g. "hafeezpet", "kondapur"), apply Title Case
  IF cleaned = lower(cleaned) THEN
    cleaned := initcap(cleaned);
  END IF;

  -- Preserve uppercase Hyderabad acronyms
  cleaned := regexp_replace(cleaned, '\mkphb\M', 'KPHB', 'gi');
  cleaned := regexp_replace(cleaned, '\mhitec\M', 'HITEC', 'gi');
  cleaned := regexp_replace(cleaned, '\mhi-tech\M', 'HITEC', 'gi');
  cleaned := regexp_replace(cleaned, '\mecil\M', 'ECIL', 'gi');
  cleaned := regexp_replace(cleaned, '\mlb\s+nagar\M', 'LB Nagar', 'gi');
  cleaned := regexp_replace(cleaned, '\mas\s+rao\s+nagar\M', 'AS Rao Nagar', 'gi');
  cleaned := regexp_replace(cleaned, '\ms\.?r\.?\s+nagar\M', 'SR Nagar', 'gi');

  RETURN cleaned;
END;
$$;

-- 2A. Normalize `area`, `city`, `state`, `service_areas` (jsonb), and SEO text columns on `vendors`
UPDATE public.vendors
SET
  area = pg_temp.normalize_location_text(area),
  city = pg_temp.normalize_location_text(city),
  state = pg_temp.normalize_location_text(state),
  service_areas = CASE
    WHEN jsonb_typeof(service_areas) <> 'array' THEN '[]'::jsonb
    ELSE COALESCE(
      (
        SELECT jsonb_agg(val)
        FROM (
          SELECT DISTINCT pg_temp.normalize_location_text(sa) AS val
          FROM jsonb_array_elements_text(service_areas) AS sa
          WHERE btrim(sa) <> ''
        ) sub
      ),
      '[]'::jsonb
    )
  END,
  seo_title = CASE
    WHEN seo_title IS NULL THEN NULL
    -- Clear broken titles ending with dangling " in | FindMyBites" so the app generates clean titles
    WHEN seo_title ~* '\s+(in|at|for|near)\s*\|\s*(FindMyBites|PimpMyParty)\s*$' THEN NULL
    ELSE regexp_replace(
      regexp_replace(
        regexp_replace(seo_title, '\msesunderabad\M', 'Secunderabad', 'gi'),
        '\msecunderbad\M', 'Secunderabad', 'gi'
      ),
      '\mhafeezpet\M', 'Hafeezpet', 'g'
    )
  END,
  seo_description = CASE
    WHEN seo_description IS NULL THEN NULL
    ELSE regexp_replace(
      regexp_replace(
        regexp_replace(seo_description, '\msesunderabad\M', 'Secunderabad', 'gi'),
        '\msecunderbad\M', 'Secunderabad', 'gi'
      ),
      '\mhafeezpet\M', 'Hafeezpet', 'g'
    )
  END,
  seo_keywords = CASE
    WHEN seo_keywords IS NULL THEN NULL
    ELSE regexp_replace(
      regexp_replace(seo_keywords, '\msesunderabad\M', 'Secunderabad', 'gi'),
      '\msecunderbad\M', 'Secunderabad', 'gi'
    )
  END,
  updated_at = now()
WHERE
  area IS DISTINCT FROM pg_temp.normalize_location_text(area)
  OR city IS DISTINCT FROM pg_temp.normalize_location_text(city)
  OR state IS DISTINCT FROM pg_temp.normalize_location_text(state)
  OR COALESCE(seo_title, '') ~* 'sesunderabad|secunderbad|\mhafeezpet\M|\s+(in|at|for|near)\s*\|\s*(FindMyBites|PimpMyParty)\s*$'
  OR COALESCE(seo_description, '') ~* 'sesunderabad|secunderbad|\mhafeezpet\M'
  OR COALESCE(seo_keywords, '') ~* 'sesunderabad|secunderbad'
  OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(service_areas) = 'array' THEN service_areas ELSE '[]'::jsonb END
    ) AS sa
    WHERE sa IS DISTINCT FROM pg_temp.normalize_location_text(sa)
  );

-- 2B. Recategorize Mani's Kitchen (biryani / savory cloud kitchen) out of "Home Bakers & Cloud Kitchens"
-- into "Home Food & Cloud Kitchens" so it never appears on cake or baker pages.
UPDATE public.vendors
SET
  category = 'Home Food & Cloud Kitchens',
  specialties = CASE
    WHEN jsonb_typeof(specialties) <> 'array' OR jsonb_array_length(specialties) = 0
      THEN '["Home Food & Cloud Kitchens"]'::jsonb
    ELSE COALESCE(
      (
        SELECT jsonb_agg(val)
        FROM (
          SELECT DISTINCT
            CASE
              WHEN lower(s) = 'home bakers & cloud kitchens' THEN 'Home Food & Cloud Kitchens'
              ELSE s
            END AS val
          FROM jsonb_array_elements_text(specialties) AS s
          WHERE btrim(s) <> ''
        ) sub
      ),
      '["Home Food & Cloud Kitchens"]'::jsonb
    )
  END,
  updated_at = now()
WHERE slug = 'mani-s-kitchen-hyderabad'
  AND category <> 'Home Food & Cloud Kitchens';

-- 2C. Normalize typo cities in `bookings` and `event_requests` (if any exist)
UPDATE public.bookings
SET vendor_city = pg_temp.normalize_location_text(vendor_city),
    updated_at = now()
WHERE vendor_city IS NOT NULL
  AND vendor_city IS DISTINCT FROM pg_temp.normalize_location_text(vendor_city);

UPDATE public.event_requests
SET city = pg_temp.normalize_location_text(city),
    updated_at = now()
WHERE city IS NOT NULL
  AND city IS DISTINCT FROM pg_temp.normalize_location_text(city);

COMMIT;

-- ============================================================================
-- SECTION 3: POST-MIGRATION VERIFICATION
-- ============================================================================
SELECT id, slug, name, category, area, city, state, service_areas, seo_title
FROM public.vendors
WHERE status = 'active'
ORDER BY updated_at DESC
LIMIT 25;
