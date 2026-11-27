-- How it works: Adds an optional timestamp column to public.ads for tracking when a feature placement expires.
-- How to run: Apply via `supabase db push` or `supabase db reset` in local env; runs automatically in CI/CD migrations pipeline.
-- Assumptions: Existing rows should treat the column as nullable; timezone awareness needed for comparisons.
-- Limits: No backfill; scheduling logic elsewhere must handle NULL as "not featured".

alter table public.ads
  add column if not exists featured_until timestamptz;

comment on column public.ads.featured_until is
  'Timestamp (UTC) when the paid feature placement ends; NULL indicates not currently featured.';

create index if not exists ads_featured_until_idx
  on public.ads (featured_until desc);
