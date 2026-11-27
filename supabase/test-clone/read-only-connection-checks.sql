-- READ-ONLY checks. Shows structure, counts, dates and yes/no answers only.
-- Never shows keys, tokens, emails or any row contents. Safe to run on live.

-- 1. Is the hourly/daily scheduler available, and which jobs exist?
select 'pg_cron installed' as check_name, exists (select 1 from pg_extension where extname = 'pg_cron')::text as result;

-- 2. Do the tables the code needs exist?
select t as table_name, (to_regclass('public.' || t) is not null)::text as exists_now
from unnest(array['admin_notifications','secure_credentials','currency_rates','notifications',
                  'user_platform_connections','platform_configurations','ai_credit_ledger',
                  'meta_conversion_settings','meta_conversion_events']) as t;

-- 3. Is the exchange rate recent enough for dollar prices to update?
select 'USD->GBP rate age (days)' as check_name,
       round(extract(epoch from (now() - max(updated_at))) / 86400)::text as result
from public.currency_rates where upper(from_currency) = 'USD' and upper(to_currency) = 'GBP';

-- 4. Plans and prices (no personal data).
select tier::text, price, price_gbp, price_yearly, price_yearly_gbp, is_active
from public.subscription_plans order by tier::text;

-- 5. Platform connections: status and access dates only (no keys).
select platform, enabled, test_status, last_test_at::date as last_test, token_expires_at::date as token_expiry
from public.platform_configurations order by platform;

select platform, status, count(*) as connections,
       count(*) filter (where token_expires_at < now()) as access_expired
from public.user_platform_connections group by platform, status order by platform, status;

-- 6. Are the new protections in place? (after the migrations are applied)
select 'signed-in users can read platform keys' as check_name,
       has_column_privilege('authenticated', 'public.platform_configurations', 'access_token', 'select')::text as result;
select 'signed-in users can read stored credentials' as check_name,
       has_column_privilege('authenticated', 'public.secure_credentials', 'encrypted_value', 'select')::text as result;
select 'role-change guard installed' as check_name,
       exists (select 1 from pg_trigger where tgname = 'guard_profile_role_changes' and not tgisinternal)::text as result;
