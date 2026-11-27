create or replace function public.enforce_plan_limits_publish(
  p_user_id uuid,
  p_platform_count integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_allowed boolean;
begin
  begin
    execute 'select public.enforce_plan_limits($1, $2)'
      into v_allowed
      using p_platform_count, p_user_id;
    return coalesce(v_allowed, true);
  exception
    when undefined_function or datatype_mismatch then
      execute 'select public.enforce_plan_limits($1, $2)'
        into v_allowed
        using p_user_id, p_platform_count;
      return coalesce(v_allowed, true);
  end;
end;
$$;

grant execute on function public.enforce_plan_limits_publish(uuid, integer)
  to anon, authenticated, service_role;
