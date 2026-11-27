-- Create table for storing targeting scaffolds linked to ads
create table if not exists public.ad_targeting_scaffolds (
  id uuid primary key default gen_random_uuid(),
  ad_id uuid references public.ads(id) on delete cascade,
  scaffold jsonb not null,
  created_at timestamp with time zone default now()
);

alter table public.ad_targeting_scaffolds enable row level security;

-- Allow ad owners to manage their targeting scaffolds
create policy "Allow ad owners to manage targeting scaffolds"
  on public.ad_targeting_scaffolds
  for all
  using (
    exists (
      select 1 from public.ads
      where ads.id = ad_id and ads.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.ads
      where ads.id = ad_id and ads.user_id = auth.uid()
    )
  );
