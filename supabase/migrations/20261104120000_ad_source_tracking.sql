-- Where visits to an Adverteese ad page come from.
-- Every shareable link can carry ?from=facebook (or whatsapp, email, ...).
-- The ad page reports that label here, so each business can see which
-- places they shared their ad actually sent people.
-- Counted per ad, per day, per source. Only approved ads are counted and the
-- label is cleaned so it can only be a short word.

begin;

create table if not exists public.ad_daily_source_stats (
  ad_id uuid not null references public.ads(id) on delete cascade,
  day date not null,
  source text not null,
  views integer not null default 0,
  constraint ad_daily_source_stats_pkey primary key (ad_id, day, source)
);

alter table public.ad_daily_source_stats enable row level security;

drop policy if exists "Owners read their ad source stats" on public.ad_daily_source_stats;
create policy "Owners read their ad source stats"
  on public.ad_daily_source_stats for select to authenticated
  using (
    exists (select 1 from public.ads a where a.id = ad_id and a.user_id = auth.uid())
  );

drop policy if exists "Admins read all ad source stats" on public.ad_daily_source_stats;
create policy "Admins read all ad source stats"
  on public.ad_daily_source_stats for select to authenticated
  using (public.user_is_admin());

create or replace function public.record_ad_source_visit(
  p_ad_id uuid,
  p_source text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := left(regexp_replace(lower(coalesce(p_source, '')), '[^a-z0-9_-]', '', 'g'), 24);
begin
  if p_ad_id is null or clean = '' then
    return;
  end if;
  if not exists (
    select 1 from public.ads a where a.id = p_ad_id and a.status = 'approved'
  ) then
    return;
  end if;

  insert into public.ad_daily_source_stats (ad_id, day, source, views)
  values (p_ad_id, (timezone('utc', now()))::date, clean, 1)
  on conflict on constraint ad_daily_source_stats_pkey do update
  set views = public.ad_daily_source_stats.views + 1;
end;
$$;

revoke all on function public.record_ad_source_visit(uuid, text) from public;
grant execute on function public.record_ad_source_visit(uuid, text) to anon, authenticated, service_role;

commit;
