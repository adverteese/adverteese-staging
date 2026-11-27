-- Security-definer helper that ensures the caller has a profile row.
create or replace function public.ensure_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  current_email text := coalesce((auth.jwt() ->> 'email'), null);
  result public.profiles%rowtype;
begin
  select *
    into result
    from public.profiles
   where user_id = auth.uid();

  if not found then
    insert into public.profiles (user_id, email)
         values (auth.uid(), current_email)
      returning * into result;
  else
    update public.profiles
       set email = coalesce(current_email, result.email)
     where user_id = auth.uid()
     returning * into result;
  end if;

  return result;
end;
$$;

grant execute on function public.ensure_profile() to authenticated;
