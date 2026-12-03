-- Platforms that hold a refresh token (Google Ads, YouTube) renew their one-hour
-- access automatically, so they must not raise "access needs refreshing" alerts.
-- Rewrites only that one condition inside send_scheduled_alerts(); grants are kept.
do $mig$
declare
  v_def text := pg_get_functiondef('public.send_scheduled_alerts()'::regprocedure);
  v_old text := 'and pc.token_expires_at <= now() + interval ''7 days''';
  v_new text := v_old || E'\n       and coalesce(pc.refresh_token, '''') = ''''';
begin
  if position(v_new in v_def) > 0 then
    return; -- already applied
  end if;
  if position(v_old in v_def) = 0 then
    raise exception 'expected clause not found in send_scheduled_alerts()';
  end if;
  execute replace(v_def, v_old, v_new);
end
$mig$;
