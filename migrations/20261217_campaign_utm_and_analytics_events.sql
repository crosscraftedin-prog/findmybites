-- Additive, idempotent migration for campaign analytics events & optional native UTM columns.
-- Note: The app already works immediately BEFORE running this migration (UTM attribution is
-- persisted safely inside vendors.custom_links metadata, and POST /api/db/analytics/event
-- falls back to a capped ring buffer in site_settings). Running this migration upgrades
-- analytics storage to a dedicated indexed table.

-- 1. Create dedicated campaign & onboarding funnel analytics event log table
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  props JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at
  ON public.analytics_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_event_name
  ON public.analytics_events (event_name);

CREATE INDEX IF NOT EXISTS idx_analytics_events_utm_source_campaign
  ON public.analytics_events (utm_source, utm_campaign);

-- Lock down table with RLS (only server service-role writes/reads via /api/db/analytics/*)
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.analytics_events FROM anon, authenticated;
GRANT ALL ON TABLE public.analytics_events TO service_role;

-- 2. Optional native UTM columns on vendors for direct SQL reporting (additive only)
ALTER TABLE public.vendors
  ADD COLUMN IF NOT EXISTS utm_source TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS utm_content TEXT;

-- Rollback instructions (manual, non-destructive unless desired):
-- DROP TABLE IF EXISTS public.analytics_events;
-- ALTER TABLE public.vendors DROP COLUMN IF EXISTS utm_source, DROP COLUMN IF EXISTS utm_medium, DROP COLUMN IF EXISTS utm_campaign, DROP COLUMN IF EXISTS utm_content;
