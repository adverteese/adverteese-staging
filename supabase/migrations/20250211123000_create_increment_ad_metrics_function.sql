-- Ensures clicks/views coming from the public ads page are persisted even when
-- the viewer is not authenticated. The function runs as a security definer so
-- marketplace visitors can increment metrics without needing direct update
-- access to the ads table (which remains protected by RLS).
set check_function_bodies = off;

create or replace function public.increment_ad_metrics(
  ad_id uuid,
  view_increment integer default 0,
  click_increment integer default 0
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if ad_id is null then
    raise exception 'ad_id is required';
  end if;

  if coalesce(view_increment, 0) = 0 and coalesce(click_increment, 0) = 0 then
    return;
  end if;

  update public.ads
  set
    views_count = greatest(0, coalesce(views_count, 0) + coalesce(view_increment, 0)),
    clicks_count = greatest(0, coalesce(clicks_count, 0) + coalesce(click_increment, 0)),
    updated_at = timezone('utc', now())
  where id = increment_ad_metrics.ad_id;

  if not found then
    raise warning 'increment_ad_metrics: ad % not found', ad_id;
  end if;
end;
$$;

comment on function public.increment_ad_metrics(uuid, integer, integer) is
  'Atomically increments views/clicks for an ad while bypassing RLS via security definer.';

grant execute on function public.increment_ad_metrics(uuid, integer, integer)
  to anon, authenticated, service_role;
