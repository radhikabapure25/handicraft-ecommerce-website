begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(15);

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  ('a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'cancel-owner@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'cancel-other@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'cancel-admin@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.user_roles (user_id, role)
values ('a0000000-0000-4000-8000-000000000003', 'ADMIN');

insert into public.orders (
  id,
  order_number,
  customer_id,
  customer_name,
  dest_pincode,
  shipping_mode,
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
values
  ('b0000000-0000-4000-8000-000000000001', 'CANCEL-001', 'a0000000-0000-4000-8000-000000000001', 'Owner', '560001', 'CONSOLIDATED', false, 'PREPAID_RAZORPAY', 500, 500, 0, 1, 'Test item', 'Test delivery', 'PENDING_PAYMENT'),
  ('b0000000-0000-4000-8000-000000000002', 'CANCEL-002', 'a0000000-0000-4000-8000-000000000002', 'Other', '560001', 'CONSOLIDATED', false, 'PREPAID_RAZORPAY', 500, 500, 0, 1, 'Test item', 'Test delivery', 'PENDING_PAYMENT'),
  ('b0000000-0000-4000-8000-000000000003', 'CANCEL-003', 'a0000000-0000-4000-8000-000000000001', 'Owner', '560001', 'CONSOLIDATED', true, 'COD', 500, 0, 500, 1, 'Test item', 'Test delivery', 'CONFIRMED'),
  ('b0000000-0000-4000-8000-000000000004', 'CANCEL-004', 'a0000000-0000-4000-8000-000000000001', 'Owner', '560001', 'CONSOLIDATED', true, 'COD', 500, 0, 500, 1, 'Test item', 'Test delivery', 'CRAFTING'),
  ('b0000000-0000-4000-8000-000000000005', 'CANCEL-005', 'a0000000-0000-4000-8000-000000000001', 'Owner', '560001', 'CONSOLIDATED', true, 'COD', 500, 0, 500, 1, 'Test item', 'Test delivery', 'SHIPPED'),
  ('b0000000-0000-4000-8000-000000000006', 'CANCEL-006', 'a0000000-0000-4000-8000-000000000001', 'Owner', '560001', 'CONSOLIDATED', true, 'COD', 500, 0, 500, 1, 'Test item', 'Test delivery', 'DELIVERED'),
  ('b0000000-0000-4000-8000-000000000007', 'CANCEL-007', 'a0000000-0000-4000-8000-000000000001', 'Owner', '560001', 'CONSOLIDATED', true, 'COD', 500, 0, 500, 1, 'Test item', 'Test delivery', 'CANCELLED'),
  ('b0000000-0000-4000-8000-000000000008', 'CANCEL-008', 'a0000000-0000-4000-8000-000000000001', 'Owner', '560001', 'CONSOLIDATED', false, 'PREPAID_RAZORPAY', 500, 500, 0, 1, 'Test item', 'Test delivery', 'PENDING_PAYMENT');

insert into public.payment_intents (order_id, kind, razorpay_order_id, amount_paise, status)
values
  ('b0000000-0000-4000-8000-000000000001', 'FULL_PREPAID', 'cancel-rzp-order-1', 500, 'CREATED'),
  ('b0000000-0000-4000-8000-000000000008', 'FULL_PREPAID', 'cancel-rzp-order-8', 500, 'CREATED');

select extensions.is(
  public.cancel_checkout_order(
    'b0000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'PENDING_PAYMENT',
    false
  ),
  'CANCELLED'::public.order_status,
  'customer can cancel own pending-payment order'
);

select extensions.is(
  (select status from public.payment_intents where razorpay_order_id = 'cancel-rzp-order-1'),
  'FAILED',
  'pending intent is invalidated when cancellation commits'
);

select extensions.throws_ok(
  $$select * from public.capture_checkout_payment('cancel-rzp-order-1', 'pay-too-late')$$,
  'P0001',
  'ORDER_CANCELLED',
  'late payment capture cannot confirm a cancelled order'
);

select extensions.is(
  (select status from public.orders where id = 'b0000000-0000-4000-8000-000000000001'),
  'CANCELLED'::public.order_status,
  'late capture leaves the order cancelled'
);

select extensions.throws_ok(
  $$select public.cancel_checkout_order('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'PENDING_PAYMENT', false)$$,
  'P0002',
  'ORDER_NOT_FOUND',
  'another customer cannot cancel the order'
);

select extensions.is(
  public.cancel_checkout_order(
    'b0000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000003',
    'PENDING_PAYMENT',
    true
  ),
  'CANCELLED'::public.order_status,
  'AAL2 admin can cancel another customer order'
);

select extensions.is(
  public.cancel_checkout_order(
    'b0000000-0000-4000-8000-000000000003',
    'a0000000-0000-4000-8000-000000000001',
    'CONFIRMED',
    false
  ),
  'CANCELLED'::public.order_status,
  'customer can cancel own confirmed order'
);

select extensions.throws_ok(
  $$select public.cancel_checkout_order('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'CRAFTING', false)$$,
  'P0001',
  'ORDER_NOT_CANCELLABLE',
  'crafting order cannot be cancelled'
);

select extensions.throws_ok(
  $$select public.cancel_checkout_order('b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'SHIPPED', false)$$,
  'P0001',
  'ORDER_NOT_CANCELLABLE',
  'shipped order cannot be cancelled'
);

select extensions.throws_ok(
  $$select public.cancel_checkout_order('b0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'DELIVERED', false)$$,
  'P0001',
  'ORDER_NOT_CANCELLABLE',
  'delivered order cannot be cancelled'
);

select extensions.throws_ok(
  $$select public.cancel_checkout_order('b0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'CANCELLED', false)$$,
  'P0001',
  'ORDER_NOT_CANCELLABLE',
  'already-cancelled order cannot be cancelled again'
);

select extensions.lives_ok(
  $$select * from public.capture_checkout_payment('cancel-rzp-order-8', 'pay-wins-race')$$,
  'payment capture succeeds when it wins the race'
);

select extensions.is(
  (select status from public.orders where id = 'b0000000-0000-4000-8000-000000000008'),
  'CONFIRMED'::public.order_status,
  'payment capture that commits first confirms the pending order'
);

select extensions.throws_ok(
  $$select public.cancel_checkout_order('b0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000001', 'PENDING_PAYMENT', false)$$,
  'P0001',
  'ORDER_CHANGED',
  'stale pending-payment cancellation conflicts after capture wins'
);

select extensions.throws_ok(
  $$select public.cancel_checkout_order('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003', 'PENDING_PAYMENT', false)$$,
  'P0001',
  'ADMIN_AAL2_REQUIRED',
  'admin without AAL2 cannot cancel'
);

select extensions.finish();
rollback;
