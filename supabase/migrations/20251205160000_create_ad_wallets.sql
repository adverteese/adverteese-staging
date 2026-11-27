create table if not exists public.ad_wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  currency text not null default 'USD',
  balance numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists ad_wallets_user_id_key
  on public.ad_wallets (user_id);

create table if not exists public.ad_wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.ad_wallets(id) on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  type text not null check (type in ('topup', 'spend')),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'USD',
  description text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ad_wallet_transactions_user_id_idx
  on public.ad_wallet_transactions (user_id);

create index if not exists ad_wallet_transactions_wallet_id_idx
  on public.ad_wallet_transactions (wallet_id);

alter table public.ad_wallets enable row level security;
alter table public.ad_wallet_transactions enable row level security;

create policy "Users can view their wallet"
  on public.ad_wallets
  for select
  using (auth.uid() = user_id);

create policy "Users can upsert their wallet"
  on public.ad_wallets
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update their wallet"
  on public.ad_wallets
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can view their wallet transactions"
  on public.ad_wallet_transactions
  for select
  using (auth.uid() = user_id);

create policy "Users can insert wallet transactions"
  on public.ad_wallet_transactions
  for insert
  with check (auth.uid() = user_id);

create or replace function public.touch_ad_wallet()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists ad_wallets_set_updated_at on public.ad_wallets;

create trigger ad_wallets_set_updated_at
before update on public.ad_wallets
for each row
execute function public.touch_ad_wallet();
