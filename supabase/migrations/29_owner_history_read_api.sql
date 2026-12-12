-- 29_owner_history_read_api.sql
-- Private append-only owner history already has its trigger and baseline snapshot.
-- Expose history only through an authenticated, platform-admin-checked RPC.
create or replace function public.get_shop_owner_history(p_shop uuid default null)
returns table (
  id uuid,
  shop_id uuid,
  event_type text,
  old_owner_user_id uuid,
  new_owner_user_id uuid,
  actor_user_id uuid,
  source text,
  note text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = '42501';
  end if;

  return query
    select h.id, h.shop_id, h.event_type, h.old_owner_user_id,
           h.new_owner_user_id, h.actor_user_id, h.source, h.note, h.created_at
    from private.shop_owner_history h
    where p_shop is null or h.shop_id = p_shop
    order by h.created_at desc, h.id desc;
end;
$$;

revoke all on function public.get_shop_owner_history(uuid) from public, anon;
grant execute on function public.get_shop_owner_history(uuid) to authenticated;
