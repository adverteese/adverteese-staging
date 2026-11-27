-- Pound prices for UK customers. The existing price columns stay as the
-- dollar prices shown to and charged for everyone outside the UK.
-- Basic £25 and Premium £85 a month (yearly = 10 months). Enterprise is
-- "on request" and has no listed price. Only fills empty values, so any
-- price an admin has already typed in is kept.

begin;

alter table public.subscription_plans
  add column if not exists price_gbp numeric(12,2),
  add column if not exists price_yearly_gbp numeric(12,2);

update public.subscription_plans
set price_gbp = 25, price_yearly_gbp = 250
where tier = 'basic' and price_gbp is null;

update public.subscription_plans
set price_gbp = 85, price_yearly_gbp = 850
where tier = 'premium' and price_gbp is null;

commit;
