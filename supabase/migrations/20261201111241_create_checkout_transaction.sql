insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-uploads',
  'customer-uploads',
  false,
  4194304,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create function public.create_checkout_order(
  p_order jsonb,
  p_items jsonb,
  p_payment_intents jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order_id uuid;
begin
  insert into public.orders (
    order_number,
    customer_id,
    customer_name,
    dest_pincode,
    shipping_mode,
    has_customizable_items,
    cod_eligible,
    payment_method,
    total_paise,
    upfront_paid_paise,
    cod_balance_paise,
    item_count,
    item_summary,
    estimated_delivery_text,
    status
  )
  values (
    p_order->>'order_number',
    (p_order->>'customer_id')::uuid,
    p_order->>'customer_name',
    p_order->>'dest_pincode',
    (p_order->>'shipping_mode')::public.shipping_mode,
    (p_order->>'has_customizable_items')::boolean,
    (p_order->>'cod_eligible')::boolean,
    (p_order->>'payment_method')::public.payment_method,
    (p_order->>'total_paise')::integer,
    (p_order->>'upfront_paid_paise')::integer,
    (p_order->>'cod_balance_paise')::integer,
    (p_order->>'item_count')::integer,
    p_order->>'item_summary',
    p_order->>'estimated_delivery_text',
    (p_order->>'status')::public.order_status
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id,
    seller_id,
    product_id,
    variant_id,
    gift_box_group_id,
    fulfillment_type_snapshot,
    crafting_lead_days_snapshot,
    customization_payload,
    unit_price_paise,
    quantity
  )
  select
    v_order_id,
    item.seller_id,
    item.product_id,
    item.variant_id,
    item.gift_box_group_id,
    item.fulfillment_type_snapshot,
    item.crafting_lead_days_snapshot,
    coalesce(item.customization_payload, '{}'::jsonb),
    item.unit_price_paise,
    item.quantity
  from jsonb_to_recordset(p_items) as item(
    seller_id uuid,
    product_id uuid,
    variant_id uuid,
    gift_box_group_id uuid,
    fulfillment_type_snapshot public.fulfillment_type,
    crafting_lead_days_snapshot integer,
    customization_payload jsonb,
    unit_price_paise integer,
    quantity integer
  );

  insert into public.payment_intents (order_id, kind, razorpay_order_id, amount_paise, status)
  select
    v_order_id,
    intent.kind,
    intent.razorpay_order_id,
    intent.amount_paise,
    intent.status
  from jsonb_to_recordset(p_payment_intents) as intent(
    kind text,
    razorpay_order_id text,
    amount_paise integer,
    status text
  );

  return v_order_id;
end;
$$;

create function public.capture_checkout_payment(
  p_razorpay_order_id text,
  p_razorpay_payment_id text
)
returns table (order_number text, amount_paise integer, cod_balance_paise integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_intent public.payment_intents%rowtype;
begin
  select pi.*
  into v_intent
  from public.payment_intents as pi
  where pi.razorpay_order_id = p_razorpay_order_id
  for update;

  if not found then
    raise exception 'Payment intent not found';
  end if;

  if v_intent.status = 'CAPTURED' then
    if v_intent.razorpay_payment_id is distinct from p_razorpay_payment_id then
      raise exception 'Payment intent already captured with another payment';
    end if;
  elsif v_intent.status in ('CREATED', 'AUTHORIZED') then
    update public.payment_intents
    set status = 'CAPTURED',
        razorpay_payment_id = p_razorpay_payment_id
    where id = v_intent.id;
  else
    raise exception 'Payment intent cannot be captured';
  end if;

  update public.orders
  set status = 'CONFIRMED'
  where id = v_intent.order_id
    and status = 'PENDING_PAYMENT';

  return query
  select o.order_number, v_intent.amount_paise, o.cod_balance_paise
  from public.orders as o
  where o.id = v_intent.order_id;
end;
$$;

revoke all on function public.create_checkout_order(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.capture_checkout_payment(text, text) from public, anon, authenticated;
grant execute on function public.create_checkout_order(jsonb, jsonb, jsonb) to service_role;
grant execute on function public.capture_checkout_payment(text, text) to service_role;