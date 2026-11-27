alter table if exists public.ad_wallet_transactions
  add column if not exists reference_key text;

create unique index if not exists ad_wallet_transactions_user_reference_key_uidx
  on public.ad_wallet_transactions (user_id, reference_key)
  where reference_key is not null;

drop policy if exists "Users can upsert their wallet" on public.ad_wallets;
drop policy if exists "Users can create empty wallet" on public.ad_wallets;
create policy "Users can create empty wallet"
  on public.ad_wallets
  for insert
  with check (
    auth.uid() = user_id and coalesce(balance, 0) = 0
  );

drop policy if exists "Users can update their wallet" on public.ad_wallets;
drop policy if exists "Users can insert wallet transactions" on public.ad_wallet_transactions;

create or replace function public.wallet_adjust_balance(
  p_user_id uuid,
  p_direction text,
  p_amount numeric,
  p_reference_key text default null,
  p_description text default null,
  p_metadata jsonb default null
)
returns table (
  wallet_id uuid,
  user_id uuid,
  balance numeric,
  transaction_id uuid,
  applied boolean
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_wallet public.ad_wallets%rowtype;
  v_existing_tx_id uuid;
  v_direction text := lower(trim(coalesce(p_direction, '')));
  v_reference_key text := nullif(btrim(coalesce(p_reference_key, '')), '');
  v_amount numeric := round(coalesce(p_amount, 0)::numeric, 2);
  v_new_balance numeric;
  v_tx_type text;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;

  if v_direction in ('debit', 'spend', 'reserve') then
    v_tx_type := 'spend';
  elsif v_direction in ('credit', 'refund', 'topup') then
    v_tx_type := 'topup';
  else
    raise exception 'p_direction must be debit/spend/reserve or credit/refund/topup';
  end if;

  if v_amount <= 0 then
    raise exception 'p_amount must be greater than zero';
  end if;

  insert into public.ad_wallets as w (user_id, currency, balance)
  values (p_user_id, 'USD', 0)
  on conflict do nothing;

  select w.*
  into v_wallet
  from public.ad_wallets as w
  where w.user_id = p_user_id
  for update;

  if not found then
    raise exception 'Wallet not found for user %', p_user_id;
  end if;

  if v_reference_key is not null then
    select
      tx.id
    into
      v_existing_tx_id
    from public.ad_wallet_transactions tx
    where tx.user_id = p_user_id
      and tx.reference_key = v_reference_key
    limit 1;

    if found then
      return query
      select
        v_wallet.id,
        p_user_id,
        v_wallet.balance,
        v_existing_tx_id,
        false;
      return;
    end if;
  end if;

  if v_tx_type = 'spend' then
    if coalesce(v_wallet.balance, 0) < v_amount then
      raise exception using
        errcode = 'P0001',
        message = 'INSUFFICIENT_FUNDS',
        detail = format(
          'Wallet balance %.2f is below requested debit %.2f',
          coalesce(v_wallet.balance, 0),
          v_amount
        );
    end if;
    v_new_balance := round(v_wallet.balance - v_amount, 2);
  else
    v_new_balance := round(v_wallet.balance + v_amount, 2);
  end if;

  update public.ad_wallets as w
  set balance = v_new_balance
  where w.id = v_wallet.id;

  insert into public.ad_wallet_transactions as tx (
    wallet_id,
    user_id,
    type,
    amount,
    currency,
    description,
    metadata,
    reference_key
  )
  values (
    v_wallet.id,
    p_user_id,
    v_tx_type,
    v_amount,
    coalesce(v_wallet.currency, 'USD'),
    p_description,
    coalesce(p_metadata, '{}'::jsonb),
    v_reference_key
  )
  returning tx.id into v_existing_tx_id;

  return query
  select
    v_wallet.id,
    p_user_id,
    v_new_balance,
    v_existing_tx_id,
    true;
end;
$$;

revoke all on function public.wallet_adjust_balance(uuid, text, numeric, text, text, jsonb) from public;
grant execute on function public.wallet_adjust_balance(uuid, text, numeric, text, text, jsonb) to authenticated;
grant execute on function public.wallet_adjust_balance(uuid, text, numeric, text, text, jsonb) to service_role;
