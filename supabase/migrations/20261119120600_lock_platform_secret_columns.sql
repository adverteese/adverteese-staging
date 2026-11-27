-- Platform keys can no longer be read from a browser, even by a signed-in admin.
-- Only the backend (service role, used by the platform-config function) can read
-- them. Admins can still save or overwrite keys through that function.
-- Browsers keep reading only the harmless columns below. Safe to run again.

begin;

revoke select on public.platform_configurations from anon, authenticated;

grant select (
  id, platform, enabled, sandbox_mode, daily_budget_limit, max_campaigns_per_user,
  auto_approve_ads, last_test_at, test_status, error_message, created_at, updated_at,
  token_expires_at, token_last_refreshed_at, last_credential_rotation
) on public.platform_configurations to authenticated;

-- Writes are unchanged (they stay limited to admins by the existing row rules).

commit;
