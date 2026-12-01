import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { can } from './commerce';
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
  assert.match(edgeFunction, /kind: 'COD_BALANCE_70'/);
  assert.match(migration, /'customer-uploads'[\s\S]*false/);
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
