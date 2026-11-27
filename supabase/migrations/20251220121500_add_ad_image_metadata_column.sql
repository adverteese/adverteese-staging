-- Adds a flexible metadata column so gallery items can persist template and AI provenance.
-- Run via `supabase db push` (local) or through the deployment pipeline.

begin;

alter table public.ad_images
  add column if not exists metadata jsonb not null default '{}'::jsonb;

comment on column public.ad_images.metadata is
  'Arbitrary media provenance metadata (template IDs, providers, thumbnail URLs, etc).';

create index if not exists ad_images_metadata_gin_idx on public.ad_images using gin (metadata);

commit;
