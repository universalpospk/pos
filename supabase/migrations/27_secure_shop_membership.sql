-- 27_secure_shop_membership.sql
-- Tighten existing membership authorization without changing any shop or owner records.
-- Owners can no longer write shop_members directly; platform-admin policy remains available.
-- Inactive memberships do not authorize membership, shop metadata, or role checks.

create or replace function public.is_member(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shop_members m
    where m.shop_id = p_shop
      and m.user_id = (select auth.uid())
      and m.active = true
  );
$$;

create or replace function public.has_role(p_shop uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shop_members m
    where m.shop_id = p_shop
      and m.user_id = (select auth.uid())
      and m.active = true
      and m.role = any(p_roles)
  );
$$;

drop policy if exists members_owner_write on public.shop_members;

drop policy if exists shops_member on public.shops;
create policy shops_member
on public.shops
for select
to authenticated
using (
  exists (
    select 1
    from public.shop_members m
    where m.shop_id = shops.id
      and m.user_id = (select auth.uid())
      and m.active = true
  )
);

-- Deliberately retain members_self, members_select, shops_select, and sa_all.
-- The helper functions now ensure members_select / shops_select also require active membership.
