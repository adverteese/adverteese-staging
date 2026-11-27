create table if not exists public.creative_score_history (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users (id) on delete cascade,
    score numeric not null,
    breakdown jsonb not null,
    created_at timestamptz not null default now()
);

alter table public.creative_score_history enable row level security;

create policy if not exists "Users can insert own creative score history" on public.creative_score_history
    for insert
    to authenticated
    with check (auth.uid() = user_id);

create policy if not exists "Users can view own creative score history" on public.creative_score_history
    for select
    to authenticated
    using (auth.uid() = user_id);
