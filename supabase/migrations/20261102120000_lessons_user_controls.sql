-- Each person decides which lessons Anabel may use in their new ads.
-- They can switch a lesson on or off; they can change nothing else about it.

begin;

alter table public.learning_lessons
  add column if not exists use_in_ads boolean not null default true;

-- Column-level permission: a signed-in person may update only use_in_ads.
revoke update on public.learning_lessons from authenticated;
grant update (use_in_ads) on public.learning_lessons to authenticated;

drop policy if exists "Users switch their own lessons" on public.learning_lessons;
create policy "Users switch their own lessons"
  on public.learning_lessons for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

commit;
