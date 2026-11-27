-- Lessons Anabel has learned about one business from its OWN past ads.
-- Written only by the weekly Analyst (service role). A business reads its own
-- lessons; admins read all. Lessons are deleted with the account.

begin;

create table if not exists public.learning_lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  kind text not null,
  lesson text not null,
  ads_compared integer not null,
  evidence jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint learning_lessons_user_key unique (user_id, key)
);

create index if not exists learning_lessons_user_active_idx
  on public.learning_lessons (user_id, is_active, updated_at desc);

alter table public.learning_lessons enable row level security;

drop policy if exists "Users read their own lessons" on public.learning_lessons;
create policy "Users read their own lessons"
  on public.learning_lessons for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Admins read all lessons" on public.learning_lessons;
create policy "Admins read all lessons"
  on public.learning_lessons for select to authenticated
  using (public.user_is_admin());

commit;
