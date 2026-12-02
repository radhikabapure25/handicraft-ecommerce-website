create table if not exists public.user_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Home' check (label in ('Home', 'Work', 'Other')),
  custom_label text,
  recipient_name text not null,
  phone text not null,
  flat_house text not null,
  area_street text not null,
  landmark text,
  city text not null,
  state text not null,
  pincode char(6) not null check (pincode ~ '^[1-9][0-9]{5}$'),
  latitude double precision,
  longitude double precision,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_addresses_user_default_idx
  on public.user_addresses (user_id, is_default desc, created_at desc);

drop trigger if exists user_addresses_set_updated_at on public.user_addresses;
create trigger user_addresses_set_updated_at
  before update on public.user_addresses
  for each row execute function private.set_updated_at();

alter table public.user_addresses enable row level security;

drop policy if exists "Users manage own addresses" on public.user_addresses;
create policy "Users manage own addresses"
  on public.user_addresses for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.user_addresses to authenticated;
grant all privileges on public.user_addresses to service_role;
grant execute on all functions in schema public to service_role;

create or replace function public.update_seller_product_listing(
  p_seller_profile_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_active boolean,
  p_stock_qty integer
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_stock_qty < 0 or p_stock_qty > 10000 then
    raise exception using errcode = '22023', message = 'INVALID_STOCK_QUANTITY';
  end if;

  update public.products
  set active = p_active
  where id = p_product_id
    and seller_id = p_seller_profile_id
    and deleted_at is null;
  if not found then
    raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND';
  end if;

  update public.product_variants
  set stock_qty = p_stock_qty
  where id = p_variant_id
    and product_id = p_product_id
    and deleted_at is null;
  if not found then
    raise exception using errcode = 'P0002', message = 'VARIANT_NOT_FOUND';
  end if;
end;
$$;
revoke all on function public.update_seller_product_listing(uuid, uuid, uuid, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.update_seller_product_listing(uuid, uuid, uuid, boolean, integer)
  to service_role;

create or replace function public.advance_order_fulfillment_status(
  p_order_id uuid,
  p_expected_status public.order_status,
  p_next_status public.order_status
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_status public.order_status;
  allowed_next_status public.order_status;
begin
  select status
    into current_status
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'ORDER_NOT_FOUND';
  end if;

  allowed_next_status := case current_status
    when 'CONFIRMED' then 'CRAFTING'
    when 'CRAFTING' then 'SHIPPED'
    when 'SHIPPED' then 'DELIVERED'
    else null
  end;
  if current_status is distinct from p_expected_status
     or allowed_next_status is distinct from p_next_status then
    raise exception using errcode = '40001', message = 'ORDER_STATUS_CONFLICT';
  end if;

  update public.orders set status = p_next_status where id = p_order_id;
end;
$$;
revoke all on function public.advance_order_fulfillment_status(uuid, public.order_status, public.order_status)
  from public, anon, authenticated;
grant execute on function public.advance_order_fulfillment_status(uuid, public.order_status, public.order_status)
  to service_role;

grant insert, update, delete on public.user_roles to authenticated;
create policy "AAL2 admins can insert role grants"
  on public.user_roles for insert to authenticated
  with check (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  );
create policy "AAL2 admins can update role grants"
  on public.user_roles for update to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  );
create policy "AAL2 admins can delete role grants"
  on public.user_roles for delete to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

grant update on public.seller_profiles, public.corporate_quotes, public.store_policy to authenticated;
create policy "AAL2 admins can update seller profiles"
  on public.seller_profiles for update to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  );
create policy "AAL2 admins can update corporate quotes"
  on public.corporate_quotes for update to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  );
create policy "AAL2 admins can update store policy"
  on public.store_policy for update to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

grant update (status) on public.orders to authenticated;
create policy "AAL2 admins can update order status"
  on public.orders for update to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    (select private.current_user_has_role('ADMIN'))
    and (auth.jwt() ->> 'aal') = 'aal2'
  );
