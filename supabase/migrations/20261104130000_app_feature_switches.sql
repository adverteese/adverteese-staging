-- On/off switches an admin can flip without a code change.
-- First switch: "planning_steps" (the Planner, Strategist and Checker that
-- run when Anabel makes an ad). No row means "on".

begin;

create table if not exists public.app_feature_switches (
  key text primary key,
  enabled boolean not null default true,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table public.app_feature_switches enable row level security;

drop policy if exists "Admins read feature switches" on public.app_feature_switches;
create policy "Admins read feature switches"
  on public.app_feature_switches for select to authenticated
  using (public.user_is_admin());

drop policy if exists "Admins add feature switches" on public.app_feature_switches;
create policy "Admins add feature switches"
  on public.app_feature_switches for insert to authenticated
  with check (public.user_is_admin());

drop policy if exists "Admins change feature switches" on public.app_feature_switches;
create policy "Admins change feature switches"
  on public.app_feature_switches for update to authenticated
  using (public.user_is_admin())
  with check (public.user_is_admin());

insert into public.app_feature_switches (key, enabled)
values ('planning_steps', true)
on conflict (key) do nothing;

commit;
