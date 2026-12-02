-- Adds an admin notification whenever a new profile (signup) is created.
-- Applied live 2 Dec 2026 via Supabase. Failure to notify never blocks signup.
create or replace function public.notify_admin_new_signup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.admin_notifications (type, title, message, priority, metadata)
    values ('user_signup','New signup',
      coalesce(nullif(trim(concat_ws(' ', new.first_name, new.last_name)), ''), 'A new user')
        || ' (' || coalesce(new.email, 'no email') || ') just created an account.',
      'medium', jsonb_build_object('key','signup:'||new.user_id::text,'user_id',new.user_id));
  exception when others then null;
  end;
  return new;
end; $$;
revoke all on function public.notify_admin_new_signup() from public, anon, authenticated;
grant execute on function public.notify_admin_new_signup() to service_role;
drop trigger if exists notify_admin_new_signup on public.profiles;
create trigger notify_admin_new_signup after insert on public.profiles
  for each row execute function public.notify_admin_new_signup();
