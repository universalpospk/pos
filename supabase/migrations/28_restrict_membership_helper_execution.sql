-- 28_restrict_membership_helper_execution.sql
-- Membership helpers are only needed by signed-in app users and RLS policies.
revoke all on function public.is_member(uuid) from public;
revoke all on function public.is_member(uuid) from anon;
grant execute on function public.is_member(uuid) to authenticated;

revoke all on function public.has_role(uuid, text[]) from public;
revoke all on function public.has_role(uuid, text[]) from anon;
grant execute on function public.has_role(uuid, text[]) to authenticated;

drop policy if exists members_select on public.shop_members;
create policy members_select
on public.shop_members
for select
to authenticated
using (public.is_member(shop_id));

drop policy if exists shops_select on public.shops;
create policy shops_select
on public.shops
for select
to authenticated
using (public.is_member(id));
