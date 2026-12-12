-- 30_secure_owner_transfer.sql
-- Run after 29_owner_history_read_api.sql.
-- Locks owner membership mutations behind the platform-admin transfer RPC.
-- Adds: private.guard_shop_owner_changes(), public.admin_transfer_shop_owner().
-- Existing ownership assignments are not changed.

create or replace function private.guard_shop_owner_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_catalog.current_setting('app.owner_transfer_active', true) = 'true' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' and old.role = 'owner' then
    raise exception 'owner_membership_requires_transfer_workflow';
  elsif tg_op = 'UPDATE' and (
    (old.role = 'owner' and (new.role <> 'owner' or new.active is distinct from old.active or new.shop_id is distinct from old.shop_id or new.user_id is distinct from old.user_id))
    or (old.role <> 'owner' and new.role = 'owner')
  ) then
    raise exception 'owner_membership_requires_transfer_workflow';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists trg_guard_shop_owner_changes on public.shop_members;
create trigger trg_guard_shop_owner_changes
before update or delete on public.shop_members
for each row execute function private.guard_shop_owner_changes();

create or replace function private.capture_shop_owner_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shop uuid;
  v_old_owner uuid;
  v_new_owner uuid;
  v_event text;
begin
  if pg_catalog.current_setting('app.owner_transfer_active', true) = 'true' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'INSERT' then
    if new.role <> 'owner' then return new; end if;
    v_shop := new.shop_id; v_new_owner := new.user_id; v_event := 'owner_added';
  elsif tg_op = 'DELETE' then
    if old.role <> 'owner' then return old; end if;
    v_shop := old.shop_id; v_old_owner := old.user_id; v_event := 'owner_removed';
  else
    if old.role <> 'owner' and new.role <> 'owner' then return new; end if;
    if old.role = 'owner' and new.role = 'owner' and old.user_id = new.user_id then return new; end if;
    v_shop := coalesce(new.shop_id, old.shop_id);
    if old.role = 'owner' then v_old_owner := old.user_id; end if;
    if new.role = 'owner' then v_new_owner := new.user_id; end if;
    if v_old_owner is not null and v_new_owner is not null then v_event := 'owner_replaced';
    elsif v_old_owner is not null then v_event := 'owner_removed';
    else v_event := 'owner_added'; end if;
  end if;
  insert into private.shop_owner_history
    (shop_id,event_type,old_owner_user_id,new_owner_user_id,actor_user_id,source)
  values
    (v_shop,v_event,v_old_owner,v_new_owner,(select auth.uid()),'shop_members_trigger');
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

create or replace function public.admin_transfer_shop_owner(
  p_shop uuid,
  p_new_owner uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old_owner uuid;
  v_owner_count integer;
  v_reason text := pg_catalog.btrim(coalesce(p_reason, ''));
begin
  if v_actor is null or not public.is_platform_admin() then
    raise exception 'forbidden';
  end if;
  if p_shop is null or p_new_owner is null then
    raise exception 'shop_and_new_owner_required';
  end if;
  if pg_catalog.length(v_reason) < 5 or pg_catalog.length(v_reason) > 500 then
    raise exception 'reason_must_be_5_to_500_characters';
  end if;

  perform 1 from public.shops where id = p_shop for update;
  if not found then raise exception 'shop_not_found'; end if;

  perform 1 from public.shop_members where shop_id = p_shop for update;
  select pg_catalog.count(*), pg_catalog.min(user_id)
    into v_owner_count, v_old_owner
    from public.shop_members
    where shop_id = p_shop and active = true and role = 'owner';

  if v_owner_count <> 1 then
    raise exception 'shop_must_have_exactly_one_active_owner';
  end if;
  if v_old_owner = p_new_owner then raise exception 'already_current_owner'; end if;
  if not exists (
    select 1 from public.shop_members
    where shop_id = p_shop and user_id = p_new_owner
      and active = true and role in ('manager','cashier')
  ) then
    raise exception 'new_owner_must_be_an_active_shop_member';
  end if;
  if not exists (select 1 from auth.users where id = p_new_owner) then
    raise exception 'auth_user_not_found';
  end if;

  perform pg_catalog.set_config('app.owner_transfer_active','true',true);
  update public.shop_members set role = 'owner'
    where shop_id = p_shop and user_id = p_new_owner and active = true;
  update public.shop_members set role = 'manager'
    where shop_id = p_shop and user_id = v_old_owner and active = true and role = 'owner';

  insert into private.shop_owner_history
    (shop_id,event_type,old_owner_user_id,new_owner_user_id,actor_user_id,source,note)
  values
    (p_shop,'owner_replaced',v_old_owner,p_new_owner,v_actor,'super_admin_transfer',v_reason);

  return pg_catalog.jsonb_build_object('ok',true,'shop_id',p_shop,'old_owner_user_id',v_old_owner,'new_owner_user_id',p_new_owner);
end;
$$;

revoke all on function public.admin_transfer_shop_owner(uuid,uuid,text) from public;
revoke all on function public.admin_transfer_shop_owner(uuid,uuid,text) from anon;
grant execute on function public.admin_transfer_shop_owner(uuid,uuid,text) to authenticated;
