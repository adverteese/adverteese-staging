create table if not exists public.policy_flags (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users (id) on delete set null,
    ad_id uuid references public.ads (id) on delete set null,
    type text not null,
    message text not null,
    platform text,
    created_at timestamptz not null default now()
);

create index if not exists policy_flags_user_id_idx on public.policy_flags (user_id);
create index if not exists policy_flags_ad_id_idx on public.policy_flags (ad_id);
create index if not exists policy_flags_created_at_idx on public.policy_flags (created_at);

alter table public.policy_flags enable row level security;

create policy if not exists "Users can insert policy flags" on public.policy_flags
    for insert
    to authenticated
    with check (coalesce(user_id, auth.uid()) = auth.uid());

create policy if not exists "Service role can insert policy flags" on public.policy_flags
    for insert
    to service_role
    with check (true);
