-- Adds a column to store the result of the deterministic ad-copy checks
-- (forbidden-claim scan + platform character-limit flags) so the admin
-- approval screen can show what was flagged, instead of a human having to
-- guess or re-check it by eye.
-- Run via `supabase db push` (local) or through the deployment pipeline.

begin;

alter table public.ads
  add column if not exists compliance_flags jsonb not null default '{}'::jsonb;

comment on column public.ads.compliance_flags is
  'Result of the deterministic ad-copy checks (claimIssues, lengthIssues, passed, checkedAt) plus the trust-tier decision (trustTier: fastLaneEligible, billingMode, approvedCount, rejectedCount) that decided whether this ad was offered the fast lane. Informational/audit only — does not itself block saving an ad, and fastLaneEligible never means it was auto-published.';

commit;
