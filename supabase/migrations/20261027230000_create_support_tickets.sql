-- Real support tickets for the in-app Support page (replaces the mock form).
-- Clients can create tickets (through the create-support-ticket function) and
-- read only their own. Only the service role (admin tooling / edge functions)
-- can change a ticket's status.
begin;

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  contact_email text not null,
  subject text not null check (char_length(subject) between 1 and 200),
  description text not null check (char_length(description) between 1 and 5000),
  category text not null default 'other'
    check (category in ('technical', 'billing', 'account', 'ads', 'feature', 'other')),
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_user_created
  on public.support_tickets (user_id, created_at desc);
create index if not exists idx_support_tickets_status_created
  on public.support_tickets (status, created_at desc);

alter table public.support_tickets enable row level security;

drop policy if exists "Users can read their own support tickets"
  on public.support_tickets;
create policy "Users can read their own support tickets"
  on public.support_tickets
  for select
  to authenticated
  using (auth.uid() = user_id);

-- No insert/update/delete policies on purpose: tickets are created only by
-- the create-support-ticket edge function (service role), which validates
-- and rate-limits the input.

create or replace function public.set_support_tickets_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
before update on public.support_tickets
for each row
execute function public.set_support_tickets_updated_at();

comment on table public.support_tickets is
  'Client support requests from the in-app Support page. Created by the create-support-ticket function; status is changed by admin tooling.';

commit;
