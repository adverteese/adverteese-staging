-- Ensure profiles table uses row level security so policies apply
alter table public.profiles enable row level security;

-- Make sure authenticated users can reach the table (still constrained by RLS)
grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;

-- Allow authenticated users to read their own profile record
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'Users can view own profile'
  ) then
    execute $pol$
      create policy "Users can view own profile"
        on public.profiles
        for select
        using (auth.uid() = user_id)
    $pol$;
  end if;
end
$$;

-- Allow authenticated users to create their profile row
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'Users can insert own profile'
  ) then
    execute $pol$
      create policy "Users can insert own profile"
        on public.profiles
        for insert
        with check (auth.uid() = user_id)
    $pol$;
  end if;
end
$$;

-- Allow authenticated users to update fields on their profile
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'Users can update own profile'
  ) then
    execute $pol$
      create policy "Users can update own profile"
        on public.profiles
        for update
        using (auth.uid() = user_id)
        with check (auth.uid() = user_id)
    $pol$;
  end if;
end
$$;
