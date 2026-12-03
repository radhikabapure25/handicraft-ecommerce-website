import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { can, isCancellableOrderStatus } from './commerce';
import { INITIAL_CATALOG } from './catalog';
import { BLOG_POSTS } from './blogs';
import type { ActorContext, ProductCategory } from './types';

const CUSTOMER: ActorContext = {
  userId: 'uid-customer-1',
  roles: ['CUSTOMER'],
  sellerApproved: false,
  emailVerified: true,
};

const UNAPPROVED_SELLER: ActorContext = {
  userId: 'uid-seller-pending',
  roles: ['CUSTOMER', 'SELLER'],
  sellerApproved: false,
  emailVerified: true,
};

const APPROVED_SELLER: ActorContext = {
  userId: 'uid-seller-jaipur',
  roles: ['CUSTOMER', 'SELLER'],
  sellerApproved: true,
  emailVerified: true,
};

const UNVERIFIED_SELLER: ActorContext = {
  userId: 'uid-seller-unverified',
  roles: ['CUSTOMER', 'SELLER'],
  sellerApproved: true,
  emailVerified: false,
};

const ADMIN: ActorContext = {
  userId: 'uid-admin-bootstrap',
  roles: ['CUSTOMER', 'SELLER', 'ADMIN'],
  sellerApproved: true,
  emailVerified: true,
};

test('RBAC Matrix — Customer permissions are strictly scoped to own orders only', () => {
  assert.equal(can(CUSTOMER, 'order:read', { customerId: CUSTOMER.userId }), true);
  assert.equal(can(CUSTOMER, 'order:read', { customerId: 'uid-other-buyer' }), false);
  assert.equal(can(CUSTOMER, 'order:update_status', { customerId: CUSTOMER.userId }), false);
  assert.equal(can(CUSTOMER, 'product:manage', { sellerId: CUSTOMER.userId }), false);
  assert.equal(can(CUSTOMER, 'admin:policy'), false);
  assert.equal(can(CUSTOMER, 'admin:approve_seller'), false);
});

test('order cancellation requires ownership or an AAL2 administrator and an eligible status', () => {
  const owner: ActorContext = {
    userId: 'uid-order-owner',
    roles: ['CUSTOMER'],
    sellerApproved: false,
    emailVerified: true,
  };
  const unrelatedCustomer: ActorContext = { ...owner, userId: 'uid-unrelated' };
  const seller: ActorContext = {
    ...owner,
    userId: 'uid-seller',
    roles: ['CUSTOMER', 'SELLER'],
    sellerApproved: true,
  };
  const adminWithoutAal2: ActorContext = { ...ADMIN, aal2: false };
  const adminWithAal2: ActorContext = { ...ADMIN, aal2: true };
  const order = { customerId: owner.userId, status: 'CONFIRMED' as const };

  assert.equal(can(owner, 'order:cancel', order), true);
  assert.equal(can({ ...owner }, 'order:cancel', { ...order, status: 'PENDING_PAYMENT' }), true);
  assert.equal(can(unrelatedCustomer, 'order:cancel', order), false);
  assert.equal(can(seller, 'order:cancel', order), false);
  assert.equal(can(adminWithoutAal2, 'order:cancel', order), false);
  assert.equal(can(adminWithAal2, 'order:cancel', order), true);

  for (const status of ['CRAFTING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const) {
    assert.equal(isCancellableOrderStatus(status), false);
    assert.equal(can(owner, 'order:cancel', { ...order, status }), false);
    assert.equal(can(adminWithAal2, 'order:cancel', { ...order, status }), false);
  }
  assert.equal(isCancellableOrderStatus('CONFIRMED'), true);
  assert.equal(isCancellableOrderStatus('PENDING_PAYMENT'), true);
});

test('RBAC Matrix — Seller permissions enforce approval, email verification, and cross-seller isolation', () => {
  // Pending (unapproved) seller CANNOT manage products or fulfill orders
  assert.equal(can(UNAPPROVED_SELLER, 'product:manage', { sellerId: UNAPPROVED_SELLER.userId }), false);
  assert.equal(can(UNAPPROVED_SELLER, 'order:update_status', { sellerIds: [UNAPPROVED_SELLER.userId] }), false);

  // Unverified email seller CANNOT manage products even if sellerApproved is true
  assert.equal(can(UNVERIFIED_SELLER, 'product:manage', { sellerId: UNVERIFIED_SELLER.userId }), false);

  // Approved + verified seller can manage ONLY their own products & assigned orders
  assert.equal(can(APPROVED_SELLER, 'product:manage', { sellerId: APPROVED_SELLER.userId }), true);
  assert.equal(can(APPROVED_SELLER, 'product:manage', { sellerId: 'uid-seller-kochi' }), false);
  assert.equal(can(APPROVED_SELLER, 'order:read', { sellerIds: [APPROVED_SELLER.userId] }), true);
  assert.equal(can(APPROVED_SELLER, 'order:read', { sellerIds: ['uid-seller-kochi'] }), false);
  assert.equal(can(APPROVED_SELLER, 'order:update_status', { sellerIds: [APPROVED_SELLER.userId] }), true);
  assert.equal(can(APPROVED_SELLER, 'order:update_status', { sellerIds: ['uid-seller-kochi'] }), false);

  // Approved seller can still read their own personal customer orders, but NEVER access admin tools
  assert.equal(can(APPROVED_SELLER, 'order:read', { customerId: APPROVED_SELLER.userId }), true);
  assert.equal(can(APPROVED_SELLER, 'admin:policy'), false);
  assert.equal(can(APPROVED_SELLER, 'admin:approve_seller'), false);
});

test('RBAC Matrix — Admin has full governance across policy, sellers, orders, and products', () => {
  assert.equal(can(ADMIN, 'order:read', { customerId: 'uid-anyone' }), true);
  assert.equal(can(ADMIN, 'order:update_status', { sellerIds: ['uid-any-seller'] }), true);
  assert.equal(can(ADMIN, 'product:manage', { sellerId: 'uid-any-seller' }), true);
  assert.equal(can(ADMIN, 'admin:policy'), true);
  assert.equal(can(ADMIN, 'admin:approve_seller'), true);
});

test('Supabase migrations enable RLS and enforce checkout invariants', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261201093409_initial_handicraft_schema.sql'
  );
  const migration = fs.readFileSync(migrationPath, 'utf8');

  assert.match(migration, /alter table public\.profiles enable row level security;/);
  assert.match(migration, /alter table public\.orders enable row level security;/);
  assert.match(migration, /private\.current_user_has_role\('ADMIN'\)/);
  assert.match(migration, /check \(payment_method <> 'COD' or cod_eligible\)/);
  assert.match(migration, /check \(not has_customizable_items or \(not cod_eligible and payment_method <> 'COD'\)\)/);
  assert.match(migration, /create policy "users can read their own role grants"/);
});

test('checkout migration keeps order rows and payment intents inside service-only transactions', () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261201111241_create_checkout_transaction.sql'),
    'utf8'
  );
  const edgeFunction = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/storefront-api/index.ts'),
    'utf8'
  );

  assert.match(migration, /create function public\.create_checkout_order/i);
  assert.match(migration, /create function public\.capture_checkout_payment/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /grant execute on function public\.create_checkout_order\(jsonb, jsonb, jsonb\) to service_role/i);
  assert.match(migration, /grant execute on function public\.capture_checkout_payment\(text, text\) to service_role/i);
  assert.match(edgeFunction, /kind:\s*["']COD_BALANCE_70["']/);
  assert.match(migration, /'customer-uploads'[\s\S]*false/);
});

test('checkout persists delivery address fields and hydrates them for order history', () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261203100000_persist_order_delivery_address.sql'),
    'utf8'
  );
  const edgeFunction = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/storefront-api/index.ts'),
    'utf8'
  );
  const authContext = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/AuthContext.tsx'),
    'utf8'
  );
  const workspace = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MultiRoleWorkspace.tsx'),
    'utf8'
  );

  assert.match(migration, /add column if not exists customer_phone text/i);
  assert.match(migration, /add column if not exists delivery_address_json jsonb/i);
  assert.match(migration, /add column if not exists delivery_address_text text/i);
  assert.match(migration, /customer_phone[\s\S]*delivery_address_json[\s\S]*delivery_address_text/);
  assert.match(migration, /grant all privileges on table public\.orders to service_role/i);
  assert.match(migration, /grant select \(customer_phone, delivery_address_json, delivery_address_text\)[\s\S]*to authenticated/i);
  assert.match(edgeFunction, /function orderDeliveryDetails\(/);
  assert.match(edgeFunction, /customer_phone:\s*deliveryDetails\.customerPhone/);
  assert.match(edgeFunction, /delivery_address_json:\s*deliveryDetails\.deliveryAddress/);
  assert.match(edgeFunction, /delivery_address_text:\s*deliveryDetails\.deliveryAddressText/);
  assert.match(edgeFunction, /update\(deliveryUpdate\)[\s\S]*eq\("status", "PENDING_PAYMENT"\)/);
  assert.match(authContext, /customer_phone,dest_pincode,delivery_address_json,delivery_address_text/);
  assert.match(authContext, /deliveryAddressText:\s*asString\(row\.delivery_address_text\)/);
  assert.match(workspace, /order\.deliveryAddressText/);
  assert.match(workspace, /invoiceOrder\.customerPhone/);
});

test('order cancellation and payment capture serialize on the order row', () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261201120000_secure_order_cancellation.sql'),
    'utf8'
  );
  const edgeFunction = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/functions/storefront-api/index.ts'),
    'utf8'
  );
  const persistOrder = edgeFunction.slice(
    edgeFunction.indexOf('async function persistOrder('),
    edgeFunction.indexOf('async function createPendingPayment(')
  );

  assert.match(migration, /create function public\.cancel_checkout_order/i);
  assert.match(migration, /create policy "customers and admins can read orders"[\s\S]*customer_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /set status = 'FAILED'[\s\S]*status in \('CREATED', 'AUTHORIZED'\)/i);
  assert.match(migration, /where o\.id = p_order_id[\s\S]*for update/i);
  assert.match(migration, /where o\.id = v_order_id[\s\S]*for update/i);
  assert.match(migration, /message = 'ORDER_CANCELLED'/i);
  assert.match(migration, /grant execute on function public\.cancel_checkout_order[\s\S]*to service_role/i);
  assert.match(edgeFunction, /path\s*===\s*["']\/api\/orders\/cancel["']/);
  assert.match(edgeFunction, /p_expected_status: expectedStatus/);
  assert.match(edgeFunction, /message\.includes\(["']ORDER_CANCELLED["']\)/);
  assert.match(persistOrder, /existing\.status\s*===\s*["']PENDING_PAYMENT["'][\s\S]*throw new ApiError/);
  assert.doesNotMatch(persistOrder, /\.update\(\{\s*status:\s*["']CONFIRMED["']\s*\}\)/);
});

test('Catalog has 20 active products across all 5 categories with 100% unique photos, and Blog has 10 unique shoppable posts', () => {
  assert.equal(INITIAL_CATALOG.length, 20);
  const categories: ProductCategory[] = [
    'Bouquets',
    'Crochet',
    'Ceramics & Candles',
    'Hampers',
    'Keepsakes',
  ];
  for (const cat of categories) {
    const count = INITIAL_CATALOG.filter((p) => p.category === cat).length;
    assert.ok(count >= 3, `Expected at least 3 products in ${cat}, found ${count}`);
  }

  // Strict UI/UX invariant: ZERO duplicate primary product images across the entire catalog
  const uniqueProductImages = new Set(INITIAL_CATALOG.map((p) => p.imageUrl));
  assert.equal(
    uniqueProductImages.size,
    INITIAL_CATALOG.length,
    'Every product in INITIAL_CATALOG must have a unique primary photograph'
  );

  // Blog integrity: 10 unique posts, 10 unique cover photos, and 100% valid relatedProductSlug links
  assert.equal(BLOG_POSTS.length, 10, 'Expected exactly 10 published blog posts');
  const uniqueSlugs = new Set(BLOG_POSTS.map((b) => b.slug));
  assert.equal(uniqueSlugs.size, 10, 'All 10 blog slugs must be unique');

  const uniqueBlogCovers = new Set(BLOG_POSTS.map((b) => b.coverImage));
  assert.equal(uniqueBlogCovers.size, 10, 'All 10 blog cover images must be unique');

  const catalogSlugs = new Set(INITIAL_CATALOG.map((p) => p.slug));
  for (const post of BLOG_POSTS) {
    assert.ok(
      catalogSlugs.has(post.relatedProductSlug),
      `Blog post ${post.id} links to missing product slug: ${post.relatedProductSlug}`
    );
  }
});
