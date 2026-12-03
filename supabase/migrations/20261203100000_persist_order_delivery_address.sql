alter table public.orders
  add column if not exists customer_phone text,
  add column if not exists delivery_address_json jsonb,
  add column if not exists delivery_address_text text;

grant all privileges on table public.orders to service_role;
grant select (customer_phone, delivery_address_json, delivery_address_text)
  on table public.orders to authenticated;

create or replace function public.create_checkout_order(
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
    customer_phone,
    dest_pincode,
    delivery_address_json,
    delivery_address_text,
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
    nullif(p_order->>'customer_phone', ''),
    p_order->>'dest_pincode',
    case
      when jsonb_typeof(p_order->'delivery_address_json') = 'object'
        then p_order->'delivery_address_json'
      else null
    end,
    nullif(p_order->>'delivery_address_text', ''),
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

revoke all on function public.create_checkout_order(jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_checkout_order(jsonb, jsonb, jsonb)
  to service_role;
