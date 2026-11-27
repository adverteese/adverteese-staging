-- Impact Dataset: one private row per ad that lines up
--   1. what Adverteese chose and what happened to the ad on Adverteese's side
--      (its own records: wording, goal, quality score, principles, edits,
--      approval history, enquiries, daily views),
--   2. how it performed on Adverteese's own ads page, and
--   3. how it performed on the other platforms (totals).
--
-- Adverteese's own records come first. Platform numbers are the supporting
-- part, because platforms limit what they share. Read-only; stores nothing.
-- Owners see their own ads, admins see all.
-- Needs 20261101135000_capture_adverteese_signals.sql applied first.

begin;

drop view if exists public.ad_impact_dataset;

create view public.ad_impact_dataset
with (security_invoker = true) as
select
  a.id as ad_id,
  a.user_id,
  a.created_at,
  a.status,

  -- What Adverteese chose and made (own records)
  a.objective,
  a.budget,
  a.cta_text,
  (
    nullif(btrim(coalesce(a.cta_url, '')), '') is not null
    or nullif(btrim(coalesce(a.social_links ->> 'website', '')), '') is not null
  ) as has_website,
  a.is_ai_generated,
  a.category_id,
  a.target_audience as intended_audience,
  a.publishing_platforms,
  char_length(coalesce(a.title, '')) as title_length,
  char_length(coalesce(a.description, '')) as description_length,
  exists (
    select 1 from public.ad_images i
    where i.ad_id = a.id and i.media_type = 'video'
  ) as has_video,
  (select count(*) from public.ad_images i where i.ad_id = a.id) as media_count,
  nullif(a.compliance_flags #>> '{pipeline,evaluation,overall_heuristic_score}', '')::numeric
    as quality_score,
  case
    when jsonb_typeof(a.compliance_flags #> '{pipeline,strategy,applied_evidence}') = 'array'
    then (
      select array_agg(e ->> 'principle')
      from jsonb_array_elements(a.compliance_flags #> '{pipeline,strategy,applied_evidence}') e
      where e ->> 'principle' is not null
    )
  end as principles_applied,
  a.rejection_reason,
  coalesce(
    (select p.tracking_status from public.profiles p where p.user_id = a.user_id),
    'not_sure'
  ) as tracking_status,

  -- Approval and edit history (own records)
  hist.submitted_at,
  hist.approved_at,
  case when hist.approved_at is not null and hist.submitted_at is not null
    then round(extract(epoch from (hist.approved_at - hist.submitted_at)) / 3600, 1)
  end as hours_to_approval,
  coalesce(hist.times_rejected, 0) as times_rejected,
  coalesce(edits.edit_count, 0) as edit_count,
  edits.fields_edited,

  -- On Adverteese's own ads page
  a.views_count as adverteese_views,
  a.clicks_count as adverteese_clicks,
  case when a.views_count > 0
    then round(a.clicks_count::numeric / a.views_count * 100, 2)
  end as adverteese_click_rate,
  coalesce(site7.views, 0) as adverteese_views_7d,
  coalesce(site7.clicks, 0) as adverteese_clicks_7d,
  coalesce(enq.enquiries, 0) as adverteese_enquiries,
  coalesce(taps.call_taps, 0) as adverteese_call_taps,
  coalesce(taps.email_taps, 0) as adverteese_email_taps,

  -- On the other platforms (totals across everywhere it is live)
  coalesce(p.platforms_live, 0) as platforms_live,
  coalesce(p.platforms_failed, 0) as platforms_failed,
  coalesce(p.impressions, 0) as platform_impressions,
  coalesce(p.clicks, 0) as platform_clicks,
  coalesce(p.spend, 0) as platform_spend,
  coalesce(p.conversions, 0) as platform_conversions,
  coalesce(p.reach, 0) as platform_reach,
  -- Which route the ad ran on: Adverteese's own ad accounts (paid from the
  -- wallet), the business's own connected accounts, or both.
  (
    select case
      when count(*) filter (where pub.metadata ->> 'billing_mode' = 'platform_wallet') > 0
       and count(*) filter (where pub.metadata ->> 'billing_mode' = 'connected_account') > 0
        then 'both'
      when count(*) filter (where pub.metadata ->> 'billing_mode' = 'platform_wallet') > 0
        then 'adverteese_accounts'
      when count(*) filter (where pub.metadata ->> 'billing_mode' = 'connected_account') > 0
        then 'own_account'
    end
    from public.ad_platform_publications pub
    where pub.ad_id = a.id
  ) as ran_on,
  best.platform::text as best_platform,
  best.click_rate as best_platform_click_rate
from public.ads a
left join lateral (
  select
    min(h.created_at) filter (where h.to_status = 'pending_approval') as submitted_at,
    min(h.created_at) filter (where h.to_status = 'approved') as approved_at,
    count(*) filter (where h.to_status = 'rejected') as times_rejected
  from public.ad_status_history h
  where h.ad_id = a.id
) hist on true
left join lateral (
  select
    count(*) as edit_count,
    (
      select array_agg(distinct f)
      from public.ad_edit_history e2, unnest(e2.changed_fields) f
      where e2.ad_id = a.id
    ) as fields_edited
  from public.ad_edit_history e
  where e.ad_id = a.id
) edits on true
left join lateral (
  select sum(s.views) as views, sum(s.clicks) as clicks
  from public.ad_daily_site_stats s
  where s.ad_id = a.id and s.day >= (timezone('utc', now()))::date - 6
) site7 on true
left join lateral (
  select count(*) as enquiries from public.messages m where m.ad_id = a.id
) enq on true
left join lateral (
  select sum(s.call_taps) as call_taps, sum(s.email_taps) as email_taps
  from public.ad_daily_site_stats s
  where s.ad_id = a.id
) taps on true
left join lateral (
  select
    count(*) as platforms_live,
    sum(m.impressions) as impressions,
    sum(m.clicks) as clicks,
    sum(m.spend) as spend,
    sum(m.conversions) as conversions,
    sum(m.reach) as reach,
    (
      select count(*) from public.ad_platform_publications pub
      where pub.ad_id = a.id and pub.status = 'failed'
    ) as platforms_failed
  from public.ad_platform_metrics_latest m
  where m.ad_id = a.id
) p on true
left join lateral (
  -- Best platform by share of people who clicked, once it has enough views
  -- (100 impressions) for the comparison to mean something.
  select
    m.platform,
    round(m.clicks::numeric / m.impressions * 100, 2) as click_rate
  from public.ad_platform_metrics_latest m
  where m.ad_id = a.id and m.impressions >= 100
  order by m.clicks::numeric / m.impressions desc
  limit 1
) best on true
where a.user_id = auth.uid()
  or public.user_is_admin()
  -- The weekly Analyst (service role) reads every business, one at a time.
  or auth.role() = 'service_role';

comment on view public.ad_impact_dataset is
  'One private row per ad: what Adverteese chose and recorded, how it did on Adverteese, how it did on other platforms. Feeds the What worked card and the learning.';

grant select on public.ad_impact_dataset to authenticated;
grant select on public.ad_impact_dataset to service_role;

commit;
