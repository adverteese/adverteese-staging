-- How it works: Ensures authenticated advertisers (and admins) can update their own ads while
-- row level security prevents cross-account edits. Runs safely multiple times during migrations.
alter table public.ads enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'ads'
      and policyname = 'Users can update their ads'
  ) then
    create policy "Users can update their ads"
      on public.ads
      for update
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'ads'
      and policyname = 'Admins can update any ad'
  ) then
    create policy "Admins can update any ad"
      on public.ads
      for update
      to authenticated
      using (
        exists (
          select 1
          from public.profiles
          where profiles.user_id = auth.uid()
            and profiles.role in ('admin', 'sub_admin')
        )
      )
      with check (
        exists (
          select 1
          from public.profiles
          where profiles.user_id = auth.uid()
            and profiles.role in ('admin', 'sub_admin')
        )
      );
  end if;
end
$$;
