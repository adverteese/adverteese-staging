-- Helper to let authenticated users submit their own ads for admin approval.
-- Checks ownership and only transitions draft/rejected ads to pending_approval.
create or replace function public.submit_ad_for_approval(p_ad_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_owner_id uuid;
  v_status text;
begin
  -- Resolve the caller's user id from JWT
  select auth.uid() into v_user_id;

  if v_user_id is null then
    raise exception
      using errcode = 'P0001',
            message = 'You must be signed in to submit ads for approval';
  end if;

  -- Ensure the ad exists and belongs to the caller
  select user_id, status
    into v_owner_id, v_status
  from public.ads
  where id = p_ad_id;

  if v_owner_id is null then
    raise exception
      using errcode = 'P0001',
            message = 'Ad not found';
  end if;

  if v_owner_id <> v_user_id then
    raise exception
      using errcode = '42501',
            message = 'You are not allowed to submit this ad';
  end if;

  -- Only allow transition from draft or rejected
  if v_status not in ('draft', 'rejected') then
    raise exception
      using errcode = 'P0001',
            message = 'Ad is not eligible for submission';
  end if;

  update public.ads
     set status = 'pending_approval',
         updated_at = now()
   where id = p_ad_id
     and user_id = v_user_id;

  return p_ad_id;
end;
$$;
