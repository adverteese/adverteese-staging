-- How it works: Allows authenticated users to delete their own ads and lets admins/sub_admins delete any ad.
-- Safe to rerun: Guards check for existing policies before creating.
alter table public.ads enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'ads'
      and policyname = 'Users can delete their ads'
  ) then
    create policy "Users can delete their ads"
      on public.ads
      for delete
      to authenticated
      using (user_id = auth.uid());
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
      and policyname = 'Admins can delete any ad'
  ) then
    create policy "Admins can delete any ad"
      on public.ads
      for delete
      to authenticated
      using (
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
