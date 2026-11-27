-- How it works: Adds optional template tracking columns to the public.ads table so that
-- generated ads can persist references to catalog templates and their preview assets.
-- How to run: This migration is applied automatically via `supabase db push` or the
-- project's deployment pipeline. To run locally, execute `supabase db reset` or
-- `supabase db push` from the repository root with the Supabase CLI installed.
-- Assumptions: Existing rows may not have template context; template IDs are short,
-- slug-like identifiers from the curated catalog. JSON preview payloads are arrays.
-- Limits: No automated backfill is performed; historical ads will retain NULL values
-- and downstream code must handle that case.

begin;

alter table public.ads
  add column if not exists template_id text
  check (
    template_id is null
    or (
      length(template_id) between 3 and 128
      and template_id ~ '^[a-z0-9._-]+$'
    )
  );

alter table public.ads
  add column if not exists template_media_preview jsonb
  not null default '[]'::jsonb
  check (jsonb_typeof(template_media_preview) = 'array');

create index if not exists ads_template_id_idx on public.ads (template_id);

comment on column public.ads.template_id is
  'Optional template catalog identifier used to trace provenance of generated ads.';

comment on column public.ads.template_media_preview is
  'Cached preview metadata array for template assets rendered alongside the ad.';

commit;
