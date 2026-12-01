alter table public.seller_profiles
  alter column user_id drop not null;

alter table public.products
  add column catalog_id text unique;

drop policy "customers and admins can read orders" on public.orders;
create policy "customers and admins can read orders"
  on public.orders for select to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    or (customer_id = (select auth.uid()) and status <> 'PENDING_PAYMENT')
  );

drop policy "customer or assigned approved seller can read item rows" on public.order_items;
create policy "customer or assigned approved seller can read item rows"
  on public.order_items for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and o.customer_id = (select auth.uid())
        and o.status <> 'PENDING_PAYMENT'
    )
    or exists (
      select 1 from public.orders o
      join public.seller_profiles sp on sp.id = public.order_items.seller_id
      where o.id = order_id
        and o.status <> 'PENDING_PAYMENT'
        and sp.user_id = (select auth.uid())
        and sp.status = 'APPROVED'
    )
    or (select private.current_user_has_role('ADMIN'))
  );

insert into public.seller_profiles (id, user_id, studio_name, status, pickup_pincode)
values
  ('00000000-0000-4000-8000-000000000101', null, 'Jaipur Silk & Petal Atelier', 'APPROVED', '302001'),
  ('00000000-0000-4000-8000-000000000102', null, 'Sahyadri Botanical Collective', 'APPROVED', '411004'),
  ('00000000-0000-4000-8000-000000000103', null, 'Kochi Cotton Craft Guild', 'APPROVED', '682001'),
  ('00000000-0000-4000-8000-000000000104', null, 'Indiranagar Studio Kiln', 'APPROVED', '560038'),
  ('00000000-0000-4000-8000-000000000105', null, 'Udaipur Brass & Paper House', 'APPROVED', '313001')
on conflict (id) do nothing;
