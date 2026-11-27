-- Add featured placement metadata columns for ads
alter table public.ads
  add column if not exists is_featured boolean not null default false,
  add column if not exists featured_days integer,
  add column if not exists featured_payment_status public.payment_status,
  add column if not exists featured_payment_reference text,
  add column if not exists featured_purchased_at timestamptz;

comment on column public.ads.is_featured is
  'Indicates whether the advertisement currently has an active featured placement set by the system or an administrator.';

comment on column public.ads.featured_days is
  'Number of days purchased or assigned for the current featured placement.';

comment on column public.ads.featured_payment_status is
  'Payment status associated with the featured placement transaction.';

comment on column public.ads.featured_payment_reference is
  'Reference identifier returned by the payment gateway for the featured placement purchase.';

comment on column public.ads.featured_purchased_at is
  'Timestamp when the featured placement was most recently activated.';
