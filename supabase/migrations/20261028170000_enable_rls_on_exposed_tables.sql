-- Fixes two "RLS Disabled in Public" critical findings from the Supabase
-- Security Advisor. With row-level security off, anyone holding the site's
-- public API key could read or change these tables directly.
--
-- Deliberately NOT touched here (need a separate decision/test):
--   * public.langchain_chat_histories  (not used by this codebase; may belong
--     to the n8n workflow - confirm before locking)
--   * public.advertiser_profiles view  (SECURITY DEFINER; public ad pages
--     read it, so changing it needs a test)
begin;

-- 1. Internal publishing-failure alerts. Only the monitor-platform-publish-
--    failures edge function (service role, which bypasses RLS) uses this
--    table. No policies on purpose: clients and anonymous visitors get no
--    access at all.
alter table public.platform_publish_failure_alerts enable row level security;

-- 2. Per-user settings (Settings page reads and upserts the user's own row by
--    user_id). Each signed-in user may see and change only their own row.
do $$
begin
  if to_regclass('public.user_preferences') is not null then
    execute 'alter table public.user_preferences enable row level security';

    execute 'drop policy if exists "Users manage their own preferences" on public.user_preferences';
    execute $policy$
      create policy "Users manage their own preferences"
        on public.user_preferences
        for all
        to authenticated
        using (auth.uid() = user_id)
        with check (auth.uid() = user_id)
    $policy$;
  end if;
end;
$$;

commit;
