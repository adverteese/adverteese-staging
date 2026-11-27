-- =====================================================================
-- TEST-COPY CLEAN-UP.  RUN THIS ONLY IN THE TEST COPY OF YOUR DATABASE.
-- NEVER RUN IT ON THE LIVE ADVERTEESE PROJECT.
--
-- What it does, so a test copy can never touch real customers or real
-- advertising accounts:
--   * stops every timed job and database webhook in the copy
--   * deletes vault secrets in the copy
--   * wipes the ad platforms' own secret keys and every client's connected-
--     account tokens, and puts the platforms in sandbox mode
--   * replaces every email, name and phone with a dummy, and removes
--     sign-in sessions, 2-step codes and linked social logins
--   * empties enquiries, support tickets, newsletter and job applications,
--     payments records and activity logs
--
-- Before running it, in the TEST COPY only, run this one line first:
--     create table public._this_is_the_test_clone (id int);
-- Without that table the script stops straight away and changes nothing.
-- The whole script runs as one step: if anything fails, nothing is changed.
-- =====================================================================

begin;

do $$
begin
  if to_regclass('public._this_is_the_test_clone') is null then
    raise exception 'STOPPED. This is not marked as the test copy, so nothing was changed. Create the marker table in the TEST copy first (see the top of this file).';
  end if;
end $$;

-- 1. Stop timed jobs -----------------------------------------------------------
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job;
  end if;
exception when others then
  raise notice 'Could not stop timed jobs automatically (%). Delete them by hand in Integrations > Cron.', sqlerrm;
end $$;

-- 2. Stop database webhooks (triggers that call web addresses) ------------------
do $$
declare r record;
begin
  for r in
    select t.tgname, n.nspname, c.relname
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace pn on pn.oid = p.pronamespace
    where not t.tgisinternal and pn.nspname = 'supabase_functions' and p.proname = 'http_request'
  loop
    execute format('drop trigger %I on %I.%I', r.tgname, r.nspname, r.relname);
    raise notice 'Dropped webhook trigger % on %.%', r.tgname, r.nspname, r.relname;
  end loop;
exception when others then
  raise notice 'Could not check database webhooks (%).', sqlerrm;
end $$;

-- 3. Vault secrets --------------------------------------------------------------
do $$
begin
  if to_regclass('vault.secrets') is not null then
    delete from vault.secrets;
  end if;
exception when others then
  raise notice 'Could not clear vault secrets (%). Check Database > Vault by hand.', sqlerrm;
end $$;

-- 4. The ad platforms' own keys: wipe, switch off, sandbox on ---------------------
do $$
declare col text;
begin
  if to_regclass('public.platform_configurations') is not null then
    foreach col in array array['access_token','api_key','api_secret','app_secret','client_secret','developer_token','secret','credentials_encrypted']
    loop
      if exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='platform_configurations' and column_name=col) then
        execute format('update public.platform_configurations set %I = null', col);
      end if;
    end loop;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='platform_configurations' and column_name='sandbox_mode') then
      update public.platform_configurations set sandbox_mode = true;
    end if;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='platform_configurations' and column_name='enabled') then
      update public.platform_configurations set enabled = false;
    end if;
  end if;
end $$;

-- 5. Every client's connected-account tokens --------------------------------------
do $$
begin
  if to_regclass('public.user_platform_connections') is not null then
    update public.user_platform_connections
       set access_token = null, refresh_token = null, token_expires_at = null, status = 'disconnected';
  end if;
end $$;

-- 6. Personal details: emails, names, phones ---------------------------------------
do $$
declare
  pair text[];
  pairs text[][] := array[
    array['public.profiles','email'],
    array['public.messages','sender_email'],
    array['public.newsletter_subscribers','email'],
    array['public.support_tickets','contact_email']
  ];
begin
  foreach pair slice 1 in array pairs
  loop
    if exists (select 1 from information_schema.columns
               where table_schema = split_part(pair[1],'.',1) and table_name = split_part(pair[1],'.',2) and column_name = pair[2]) then
      execute format(
        'update %s set %I = ''user-'' || substr(md5(random()::text || clock_timestamp()::text), 1, 12) || ''@example.invalid'' where %I is not null',
        pair[1], pair[2], pair[2]);
    end if;
  end loop;

  if to_regclass('public.profiles') is not null then
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='first_name') then
      update public.profiles set first_name = 'Test';
    end if;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='last_name') then
      update public.profiles set last_name = 'User';
    end if;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='avatar_url') then
      update public.profiles set avatar_url = null;
    end if;
  end if;
end $$;

-- 7. Sign-in accounts: dummy emails, no passwords, no sessions, no social logins ---------
do $$
begin
  if to_regclass('auth.users') is not null then
    update auth.users
       set email = 'user-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12) || '@example.invalid',
           phone = null,
           encrypted_password = null,
           raw_user_meta_data = '{}'::jsonb;
  end if;
  if to_regclass('auth.identities') is not null then delete from auth.identities; end if;
  if to_regclass('auth.sessions') is not null then delete from auth.sessions; end if;
  if to_regclass('auth.refresh_tokens') is not null then delete from auth.refresh_tokens; end if;
  if to_regclass('auth.mfa_factors') is not null then delete from auth.mfa_factors; end if;
exception when others then
  raise notice 'Could not fully clean sign-in accounts (%). Review the Authentication > Users page.', sqlerrm;
end $$;

-- 8. Empty tables that hold people's messages and records ---------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'user_two_factor_auth','messages','support_tickets','newsletter_subscribers',
    'job_applications','service_consultation_emails','payments','activity_logs',
    'security_audit_log','admin_action_audit','user_sessions','device_analytics',
    'notifications','admin_notifications'
  ]
  loop
    if to_regclass('public.' || t) is not null then
      begin
        execute format('delete from public.%I', t);
      exception when others then
        raise notice 'Could not empty % (%). Empty it by hand.', t, sqlerrm;
      end;
    end if;
  end loop;
end $$;

commit;

-- 9. Check: every number below should be 0 --------------------------------------------------
select 'timed jobs left' as check_name,
       case when to_regclass('cron.job') is null then 0 else (select count(*) from cron.job) end as should_be_zero
union all
select 'platform keys left',
       case when to_regclass('public.platform_configurations') is null then 0
            else (select count(*) from public.platform_configurations
                  where coalesce(api_key,'') <> '' or coalesce(api_secret,'') <> '' or coalesce(app_secret,'') <> ''
                     or coalesce(client_secret,'') <> '' or coalesce(developer_token,'') <> '' or coalesce(secret,'') <> '' or coalesce(access_token,'') <> '') end
union all
select 'client tokens left',
       case when to_regclass('public.user_platform_connections') is null then 0
            else (select count(*) from public.user_platform_connections where access_token is not null or refresh_token is not null) end
union all
select 'real-looking emails left',
       case when to_regclass('auth.users') is null then 0
            else (select count(*) from auth.users where email not like '%@example.invalid') end;
