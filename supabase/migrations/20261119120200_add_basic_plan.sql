-- Adds the Basic plan (no Basic plan exists in the live database today).
-- Pound price GBP 25 a month (GBP 250 a year, ten months), matching the pricing logic on this
-- branch. The dollar figures below are an estimate at about 1.32 dollars to the pound and can be
-- changed in Admin > Subscription Plans. Limits are a sensible middle between Free and Premium
-- and can be changed in Admin as well.
-- Does nothing if a Basic plan already exists.

begin;

insert into public.subscription_plans (
  name, tier, price, currency, base_currency,
  ad_limit, max_platforms, max_duration_days, allowed_platforms,
  ai_generation_enabled, advanced_features_enabled,
  ai_text_credits, ai_image_credits, ai_video_credits,
  ai_generation_credits, ai_generation_credits_yearly, ai_credit_cycle,
  supports_yearly, price_yearly, price_gbp, price_yearly_gbp,
  features, description, is_active
)
select
  'Basic', 'basic', 33.00, 'USD', 'USD',
  30, 2, 30,
  array['facebook_ads','instagram_ads','google_ads','youtube_ads','tiktok_ads']::public.publishing_platform[],
  true, false,
  0, 0, 0,
  5, 60, 'monthly',
  true, 330.00, 25.00, 250.00,
  '["AI ad generation", "Basic ad creation", "Campaign management", "Performance analytics", "Email support"]'::jsonb,
  'For small businesses getting started', true
where not exists (select 1 from public.subscription_plans where tier::text = 'basic');

commit;
