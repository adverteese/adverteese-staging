-- Lets admins see every support ticket and change its status from the admin
-- Support Tickets page. Clients still only see their own tickets.
-- Uses the same public.user_is_admin() helper as the profiles policy.
begin;

drop policy if exists "Admins can read all support tickets"
  on public.support_tickets;
create policy "Admins can read all support tickets"
  on public.support_tickets
  for select
  to authenticated
  using (public.user_is_admin());

drop policy if exists "Admins can update support tickets"
  on public.support_tickets;
create policy "Admins can update support tickets"
  on public.support_tickets
  for update
  to authenticated
  using (public.user_is_admin())
  with check (public.user_is_admin());

commit;
