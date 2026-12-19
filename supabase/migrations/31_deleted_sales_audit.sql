-- Universal POS: platform-admin deleted bill audit and safe restore
create table if not exists public.deleted_sales_audit (
  id uuid primary key default gen_random_uuid(), sale_id uuid not null unique, shop_id uuid not null,
  invoice_no text not null default '', total numeric not null default 0, sale_created_at timestamptz,
  deleted_at timestamptz not null, actor_user_id uuid, actor_name text not null default '',
  delete_reason text not null default '', sale_data jsonb not null, items_data jsonb not null default '[]'::jsonb,
  restored_at timestamptz, restored_by uuid
);
create index if not exists deleted_sales_audit_deleted_at_idx on public.deleted_sales_audit (deleted_at desc);
alter table public.deleted_sales_audit enable row level security;
drop policy if exists deleted_sales_audit_admin_read on public.deleted_sales_audit;
create policy deleted_sales_audit_admin_read on public.deleted_sales_audit for select to authenticated using (public.is_platform_admin());
revoke all on public.deleted_sales_audit from anon, authenticated;
grant select on public.deleted_sales_audit to authenticated;

create or replace function public.capture_deleted_sale_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_actor_name text; v_items jsonb;
begin
 if old.deleted_at is null and new.deleted_at is not null then
  select m.name into v_actor_name from public.shop_members m
   where m.shop_id=new.shop_id and m.user_id=auth.uid() order by m.active desc,m.created_at asc limit 1;
  select coalesce(jsonb_agg(i.data order by coalesce(nullif(i.data->>'line_no','')::int,0),i.id),'[]'::jsonb)
   into v_items from public.pos_sale_items i where i.shop_id=new.shop_id and i.data->>'sale_id'=new.id::text;
  insert into public.deleted_sales_audit(sale_id,shop_id,invoice_no,total,sale_created_at,deleted_at,actor_user_id,actor_name,delete_reason,sale_data,items_data)
  values(new.id,new.shop_id,coalesce(new.data->>'invoice_no',''),coalesce(nullif(new.data->>'total','')::numeric,0),
   nullif(new.data->>'created_at','')::timestamptz,new.deleted_at,auth.uid(),
   coalesce(nullif(v_actor_name,''),'نام دستیاب نہیں'),coalesce(new.data->>'void_reason',''),new.data,v_items)
  on conflict(sale_id) do update set deleted_at=excluded.deleted_at,actor_user_id=excluded.actor_user_id,
   actor_name=excluded.actor_name,delete_reason=excluded.delete_reason,sale_data=excluded.sale_data,items_data=excluded.items_data;
 end if;
 return new;
end $$;
revoke all on function public.capture_deleted_sale_audit() from public,anon,authenticated;
drop trigger if exists trg_capture_deleted_sale_audit on public.pos_sales;
create trigger trg_capture_deleted_sale_audit after update of deleted_at on public.pos_sales
 for each row execute function public.capture_deleted_sale_audit();

insert into public.deleted_sales_audit(sale_id,shop_id,invoice_no,total,sale_created_at,deleted_at,actor_user_id,actor_name,delete_reason,sale_data,items_data)
select s.id,s.shop_id,coalesce(s.data->>'invoice_no',''),coalesce(nullif(s.data->>'total','')::numeric,0),
 nullif(s.data->>'created_at','')::timestamptz,s.deleted_at,null,'پرانا ریکارڈ — حذف کرنے والے کا نام محفوظ نہیں',
 coalesce(s.data->>'void_reason',''),s.data,
 coalesce((select jsonb_agg(i.data order by coalesce(nullif(i.data->>'line_no','')::int,0),i.id)
  from public.pos_sale_items i where i.shop_id=s.shop_id and i.data->>'sale_id'=s.id::text),'[]'::jsonb)
from public.pos_sales s where s.deleted_at is not null on conflict(sale_id) do nothing;

create or replace function public.admin_restore_void_sale(p_sale_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_sale public.pos_sales%rowtype; v_now timestamptz:=clock_timestamp(); v_count int:=0;
begin
 if not public.is_platform_admin() then raise exception 'platform_admin_only' using errcode='42501'; end if;
 select * into v_sale from public.pos_sales where id=p_sale_id and deleted_at is not null for update;
 if not found then raise exception 'deleted_bill_not_found'; end if;
 if coalesce(v_sale.data->>'status','')<>'void' then raise exception 'only_void_bill_can_be_restored'; end if;
 update public.pos_sales set deleted_at=null,version=version+1,updated_at=v_now,server_ts=clock_timestamp(),
  data=jsonb_set(data,'{deleted_at}','null'::jsonb,true)||jsonb_build_object('version',version+1,'updated_at',v_now)
  where id=p_sale_id and shop_id=v_sale.shop_id;
 update public.pos_sale_items set deleted_at=null,version=version+1,updated_at=v_now,server_ts=clock_timestamp(),
  data=jsonb_set(data,'{deleted_at}','null'::jsonb,true)||jsonb_build_object('version',version+1,'updated_at',v_now)
  where shop_id=v_sale.shop_id and data->>'sale_id'=p_sale_id::text and deleted_at is not null;
 get diagnostics v_count=row_count;
 update public.deleted_sales_audit set restored_at=v_now,restored_by=auth.uid() where sale_id=p_sale_id;
 return jsonb_build_object('ok',true,'sale_id',p_sale_id,'restored_items',v_count);
end $$;
revoke all on function public.admin_restore_void_sale(uuid) from public,anon;
grant execute on function public.admin_restore_void_sale(uuid) to authenticated;
