create or replace function public.user_is_admin()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  user_role text;
begin
  if auth.uid() is null then
    return false;
  end if;

  select role
    into user_role
    from public.profiles
   where user_id = auth.uid();

  return coalesce(user_role, 'user') in ('admin', 'sub_admin');
exception
  when others then
    -- Fail safe: never escalate privileges if lookup fails
    return false;
end;
$$;

grant execute on function public.user_is_admin() to authenticated;

do $$
begin
  if not exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and tablename = 'profiles'
       and policyname = 'Admins can view any profile'
  ) then
    execute $policy$
      create policy "Admins can view any profile"
        on public.profiles
        for select
        using (
          auth.uid() = user_id
          or public.user_is_admin()
        )
    $policy$;
  end if;
end;
$$;
