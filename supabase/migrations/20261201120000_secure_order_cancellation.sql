drop policy if exists "customers and admins can read orders" on public.orders;
create policy "customers and admins can read orders"
  on public.orders for select to authenticated
  using (
    customer_id = (select auth.uid())
    or (select private.current_user_has_role('ADMIN'))
  );

drop policy if exists "customer or assigned approved seller can read item rows" on public.order_items;
create policy "customer or assigned approved seller can read item rows"
  on public.order_items for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id
        and o.customer_id = (select auth.uid())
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

create function public.cancel_checkout_order(
  p_order_id uuid,
  p_actor_user_id uuid,
  p_expected_status public.order_status,
  p_actor_aal2 boolean
)
returns public.order_status
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_is_admin boolean;
begin
  select o.*
  into v_order
  from public.orders as o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'ORDER_NOT_FOUND';
  end if;

  select exists (
    select 1
    from public.user_roles as ur
    where ur.user_id = p_actor_user_id
      and ur.role = 'ADMIN'
  )
  into v_is_admin;

  if v_is_admin then
    if not coalesce(p_actor_aal2, false) then
      raise exception using errcode = 'P0001', message = 'ADMIN_AAL2_REQUIRED';
    end if;
  elsif not exists (
    select 1
    from public.user_roles as ur
    where ur.user_id = p_actor_user_id
      and ur.role = 'CUSTOMER'
  ) or v_order.customer_id is distinct from p_actor_user_id then
    raise exception using errcode = 'P0002', message = 'ORDER_NOT_FOUND';
  end if;

  if v_order.status is distinct from p_expected_status then
    raise exception using errcode = 'P0001', message = 'ORDER_CHANGED';
  end if;

  if v_order.status not in ('CONFIRMED', 'PENDING_PAYMENT') then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_CANCELLABLE';
  end if;

  if v_order.status = 'PENDING_PAYMENT' then
    if exists (
      select 1
      from public.payment_intents as pi
      where pi.order_id = v_order.id
        and pi.status = 'CAPTURED'
    ) then
      raise exception using errcode = 'P0001', message = 'PAYMENT_ALREADY_CAPTURED';
    end if;

    update public.payment_intents
    set status = 'FAILED'
    where order_id = v_order.id
      and status in ('CREATED', 'AUTHORIZED');
  end if;

  update public.orders
  set status = 'CANCELLED'
  where id = v_order.id
    and status = p_expected_status;

  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_CHANGED';
  end if;

  return 'CANCELLED'::public.order_status;
end;
$$;

create or replace function public.capture_checkout_payment(
  p_razorpay_order_id text,
  p_razorpay_payment_id text
)
returns table (order_number text, amount_paise integer, cod_balance_paise integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order public.orders%rowtype;
  v_intent public.payment_intents%rowtype;
begin
  select pi.order_id
  into v_order_id
  from public.payment_intents as pi
  where pi.razorpay_order_id = p_razorpay_order_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'PAYMENT_INTENT_NOT_FOUND';
  end if;

  select o.*
  into v_order
  from public.orders as o
  where o.id = v_order_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'ORDER_NOT_FOUND';
  end if;

  select pi.*
  into v_intent
  from public.payment_intents as pi
  where pi.razorpay_order_id = p_razorpay_order_id
    and pi.order_id = v_order.id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'PAYMENT_INTENT_NOT_FOUND';
  end if;

  if v_order.status = 'CANCELLED' then
    raise exception using errcode = 'P0001', message = 'ORDER_CANCELLED';
  end if;

  if v_intent.status = 'CAPTURED' then
    if v_intent.razorpay_payment_id is distinct from p_razorpay_payment_id then
      raise exception using errcode = 'P0001', message = 'PAYMENT_INTENT_ALREADY_CAPTURED';
    end if;
    if v_order.status = 'PENDING_PAYMENT' then
      raise exception using errcode = 'P0001', message = 'ORDER_NOT_CONFIRMED';
    end if;
  elsif v_intent.status in ('CREATED', 'AUTHORIZED') then
    if v_order.status <> 'PENDING_PAYMENT' then
      raise exception using errcode = 'P0001', message = 'ORDER_NOT_PENDING_PAYMENT';
    end if;

    update public.payment_intents
    set status = 'CAPTURED',
        razorpay_payment_id = p_razorpay_payment_id
    where id = v_intent.id;

    update public.orders
    set status = 'CONFIRMED'
    where id = v_order.id
      and status = 'PENDING_PAYMENT';
  else
    raise exception using errcode = 'P0001', message = 'PAYMENT_INTENT_CANNOT_BE_CAPTURED';
  end if;

  return query
  select o.order_number, v_intent.amount_paise, o.cod_balance_paise
  from public.orders as o
  where o.id = v_order.id;
end;
$$;

revoke all on function public.cancel_checkout_order(uuid, uuid, public.order_status, boolean)
  from public, anon, authenticated;
grant execute on function public.cancel_checkout_order(uuid, uuid, public.order_status, boolean)
  to service_role;

revoke all on function public.capture_checkout_payment(text, text)
  from public, anon, authenticated;
grant execute on function public.capture_checkout_payment(text, text)
  to service_role;
