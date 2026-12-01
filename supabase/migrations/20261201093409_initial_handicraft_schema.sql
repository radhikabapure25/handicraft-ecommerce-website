create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create type public.app_role as enum ('CUSTOMER', 'SELLER', 'ADMIN');
create type public.seller_status as enum ('PENDING', 'APPROVED', 'SUSPENDED');
create type public.fulfillment_type as enum ('READY_TO_SHIP', 'MADE_TO_ORDER');
create type public.gift_box_size_slot as enum ('TINY', 'SMALL', 'MEDIUM', 'LARGE');
create type public.shipping_mode as enum ('CONSOLIDATED', 'SPLIT');
create type public.payment_method as enum ('PREPAID_RAZORPAY', 'HYBRID_30_70', 'COD');
create type public.order_status as enum ('CONFIRMED', 'CRAFTING', 'SHIPPED', 'DELIVERED', 'CANCELLED');
create type public.quote_status as enum ('NEW', 'REVIEWING', 'QUOTED', 'CLOSED');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text not null default 'Handicraft Member' check (char_length(display_name) between 1 and 100),
  phone_e164 text check (phone_e164 is null or char_length(phone_e164) between 8 and 20),
  dpdp_consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index profiles_email_idx on public.profiles (email);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_role_user_idx on public.user_roles (role, user_id);

create table public.seller_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  studio_name text not null check (char_length(studio_name) between 1 and 100),
  status public.seller_status not null default 'PENDING',
  pickup_pincode char(6) check (pickup_pincode is null or pickup_pincode ~ '^[1-9][0-9]{5}$'),
  gstin text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index seller_profiles_status_user_idx on public.seller_profiles (status, user_id);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_profiles (id),
  slug text not null unique check (char_length(slug) between 1 and 160),
  title text not null check (char_length(title) between 2 and 120),
  subtitle text not null default '',
  description text not null default '',
  category text not null check (category in ('Bouquets', 'Crochet', 'Ceramics & Candles', 'Hampers', 'Keepsakes')),
  image_url text not null default '',
  gallery_images jsonb not null default '[]'::jsonb check (jsonb_typeof(gallery_images) = 'array'),
  fulfillment_type public.fulfillment_type not null,
  crafting_lead_days integer not null default 0 check (crafting_lead_days >= 0),
  gift_box_eligible boolean not null default false,
  gift_box_size_slot public.gift_box_size_slot not null default 'SMALL',
  is_customizable boolean not null default false,
  customization_schema jsonb not null default '{}'::jsonb check (jsonb_typeof(customization_schema) = 'object'),
  model_3d_type text,
  active boolean not null default false,
  rating numeric(2, 1) not null default 0 check (rating between 0 and 5),
  review_count integer not null default 0 check (review_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index products_seller_active_idx on public.products (seller_id, active) where deleted_at is null;
create index products_category_active_idx on public.products (category, active) where deleted_at is null;

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique,
  label text not null default 'Studio Edition',
  price_paise integer not null check (price_paise >= 0),
  weight_grams integer not null default 0 check (weight_grams >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, product_id)
);
create index product_variants_product_active_idx on public.product_variants (product_id, active) where deleted_at is null;

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index carts_user_id_idx on public.carts (user_id);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  composite_item_hash char(64) not null check (composite_item_hash ~ '^[a-f0-9]{64}$'),
  product_id uuid not null references public.products (id),
  variant_id uuid not null,
  gift_box_group_id uuid,
  customization_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(customization_payload) = 'object'),
  quantity integer not null check (quantity between 1 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, composite_item_hash),
  foreign key (variant_id, product_id) references public.product_variants (id, product_id)
);
create index cart_items_cart_id_idx on public.cart_items (cart_id);
create index cart_items_product_id_idx on public.cart_items (product_id);
create index cart_items_variant_id_idx on public.cart_items (variant_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique check (char_length(order_number) between 4 and 40),
  customer_id uuid not null references public.profiles (id),
  customer_name text not null check (char_length(customer_name) between 1 and 100),
  dest_pincode char(6) not null check (dest_pincode ~ '^[1-9][0-9]{5}$'),
  shipping_mode public.shipping_mode not null,
  has_customizable_items boolean not null default false,
  cod_eligible boolean not null default false,
  payment_method public.payment_method not null,
  total_paise integer not null check (total_paise >= 0),
  upfront_paid_paise integer not null check (upfront_paid_paise >= 0),
  cod_balance_paise integer not null check (cod_balance_paise >= 0),
  item_count integer not null check (item_count > 0),
  item_summary text not null check (char_length(item_summary) <= 500),
  estimated_delivery_text text not null check (char_length(estimated_delivery_text) <= 140),
  status public.order_status not null default 'CONFIRMED',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (upfront_paid_paise + cod_balance_paise = total_paise),
  check (payment_method <> 'COD' or cod_eligible),
  check (not has_customizable_items or (not cod_eligible and payment_method <> 'COD'))
);
create index orders_customer_created_idx on public.orders (customer_id, created_at desc) where deleted_at is null;
create index orders_status_created_idx on public.orders (status, created_at desc);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  seller_id uuid references public.seller_profiles (id),
  shipment_group text not null check (shipment_group in ('CONSOLIDATED', 'READY_TO_SHIP', 'MADE_TO_ORDER')),
  origin_pincode char(6) check (origin_pincode is null or origin_pincode ~ '^[1-9][0-9]{5}$'),
  dest_pincode char(6) not null check (dest_pincode ~ '^[1-9][0-9]{5}$'),
  shipping_fee_paise integer not null default 0 check (shipping_fee_paise >= 0),
  estimated_transit_days integer check (estimated_transit_days is null or estimated_transit_days >= 0),
  estimated_delivery_date date,
  shiprocket_awb text,
  status text not null default 'PENDING',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shipments_order_id_idx on public.shipments (order_id);
create index shipments_seller_id_idx on public.shipments (seller_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  seller_id uuid not null references public.seller_profiles (id),
  shipment_id uuid references public.shipments (id),
  product_id uuid references public.products (id),
  variant_id uuid references public.product_variants (id),
  gift_box_group_id uuid,
  fulfillment_type_snapshot public.fulfillment_type not null,
  crafting_lead_days_snapshot integer not null check (crafting_lead_days_snapshot >= 0),
  customization_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(customization_payload) = 'object'),
  unit_price_paise integer not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now()
);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_seller_order_idx on public.order_items (seller_id, order_id);
create index order_items_product_id_idx on public.order_items (product_id);
create index order_items_variant_id_idx on public.order_items (variant_id);

create table public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  kind text not null check (kind in ('FULL_PREPAID', 'DEPOSIT_30', 'COD_BALANCE_70')),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  amount_paise integer not null check (amount_paise >= 0),
  status text not null default 'CREATED' check (status in ('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payment_intents_order_id_idx on public.payment_intents (order_id);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id)
);

create table public.corporate_quotes (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid references public.profiles (id),
  company_name text not null check (char_length(company_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 100),
  occasion text not null check (char_length(occasion) between 2 and 80),
  quantity integer not null check (quantity > 0),
  budget_per_box_paise integer not null check (budget_per_box_paise >= 0),
  delivery_pincode char(6) not null check (delivery_pincode ~ '^[1-9][0-9]{5}$'),
  notes text not null default '' check (char_length(notes) <= 600),
  status public.quote_status not null default 'NEW',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index corporate_quotes_requester_created_idx on public.corporate_quotes (requester_id, created_at desc);
create index corporate_quotes_status_created_idx on public.corporate_quotes (status, created_at desc);

create table public.store_policy (
  id text primary key default 'main' check (id = 'main'),
  allow_hybrid_deposit boolean not null default false,
  hybrid_min_order_paise integer not null default 150000 check (hybrid_min_order_paise >= 0),
  hybrid_deposit_percent integer not null default 30 check (hybrid_deposit_percent between 1 and 99),
  free_shipping_threshold_paise integer not null default 149900 check (free_shipping_threshold_paise >= 0),
  updated_at timestamptz not null default now()
);
insert into public.store_policy (id) values ('main') on conflict (id) do nothing;

create table public.notification_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (char_length(email) <= 180),
  notify_new_products boolean not null default true,
  notify_saturday_offers boolean not null default true,
  notify_blog_stories boolean not null default false,
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz
);

create table public.custom_uploads (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles (id) on delete cascade,
  object_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 4194304),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index custom_uploads_owner_created_idx on public.custom_uploads (owner_user_id, created_at desc);

create or replace function private.current_user_has_role(_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = _role
  );
$$;
revoke all on function private.current_user_has_role(public.app_role) from public, anon;
grant execute on function private.current_user_has_role(public.app_role) to authenticated;
grant usage on schema private to authenticated;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, phone_e164)
  values (
    new.id,
    new.email,
    coalesce(nullif(left(new.raw_user_meta_data ->> 'full_name', 100), ''), 'Handicraft Member'),
    new.phone
  );

  insert into public.user_roles (user_id, role)
  values (new.id, 'CUSTOMER');

  return new;
end;
$$;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger seller_profiles_set_updated_at before update on public.seller_profiles
  for each row execute function private.set_updated_at();
create trigger products_set_updated_at before update on public.products
  for each row execute function private.set_updated_at();
create trigger product_variants_set_updated_at before update on public.product_variants
  for each row execute function private.set_updated_at();
create trigger carts_set_updated_at before update on public.carts
  for each row execute function private.set_updated_at();
create trigger cart_items_set_updated_at before update on public.cart_items
  for each row execute function private.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
  for each row execute function private.set_updated_at();
create trigger shipments_set_updated_at before update on public.shipments
  for each row execute function private.set_updated_at();
create trigger payment_intents_set_updated_at before update on public.payment_intents
  for each row execute function private.set_updated_at();
create trigger corporate_quotes_set_updated_at before update on public.corporate_quotes
  for each row execute function private.set_updated_at();
create trigger store_policy_set_updated_at before update on public.store_policy
  for each row execute function private.set_updated_at();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.seller_profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.shipments enable row level security;
alter table public.order_items enable row level security;
alter table public.payment_intents enable row level security;
alter table public.webhook_events enable row level security;
alter table public.corporate_quotes enable row level security;
alter table public.store_policy enable row level security;
alter table public.notification_subscribers enable row level security;
alter table public.custom_uploads enable row level security;

revoke all on public.profiles, public.user_roles, public.seller_profiles, public.products,
  public.product_variants, public.carts, public.cart_items, public.orders, public.shipments,
  public.order_items, public.payment_intents, public.webhook_events, public.corporate_quotes,
  public.store_policy, public.notification_subscribers, public.custom_uploads
from anon, authenticated;

grant select on public.products, public.product_variants, public.store_policy to anon, authenticated;
grant select on public.profiles, public.user_roles, public.seller_profiles, public.carts,
  public.cart_items, public.orders, public.order_items, public.corporate_quotes,
  public.custom_uploads to authenticated;
grant update (display_name, phone_e164, dpdp_consent_at) on public.profiles to authenticated;
grant insert, update, delete on public.carts, public.cart_items to authenticated;
grant insert on public.corporate_quotes to authenticated;
grant insert, update on public.products, public.product_variants to authenticated;

create policy "profile owner or admin can read profiles"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.current_user_has_role('ADMIN')));
create policy "profile owner can update own allowed fields"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "users can read their own role grants"
  on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));
create policy "admins can read role grants"
  on public.user_roles for select to authenticated
  using ((select private.current_user_has_role('ADMIN')));

create policy "seller can read own seller profile"
  on public.seller_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy "admins can read seller profiles"
  on public.seller_profiles for select to authenticated
  using ((select private.current_user_has_role('ADMIN')));

create policy "active products are public"
  on public.products for select to anon, authenticated
  using (active and deleted_at is null);
create policy "admins can read all products"
  on public.products for select to authenticated
  using ((select private.current_user_has_role('ADMIN')));
create policy "approved seller can insert own products"
  on public.products for insert to authenticated
  with check (
    (select private.current_user_has_role('SELLER'))
    and exists (
      select 1 from public.seller_profiles sp
      where sp.id = seller_id and sp.user_id = (select auth.uid()) and sp.status = 'APPROVED'
    )
  );
create policy "approved seller or admin can update products"
  on public.products for update to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    or (
      (select private.current_user_has_role('SELLER'))
      and exists (
        select 1 from public.seller_profiles sp
        where sp.id = seller_id and sp.user_id = (select auth.uid()) and sp.status = 'APPROVED'
      )
    )
  )
  with check (
    (select private.current_user_has_role('ADMIN'))
    or (
      (select private.current_user_has_role('SELLER'))
      and exists (
        select 1 from public.seller_profiles sp
        where sp.id = seller_id and sp.user_id = (select auth.uid()) and sp.status = 'APPROVED'
      )
    )
  );
create policy "active variants are public"
  on public.product_variants for select to anon, authenticated
  using (
    active and deleted_at is null and exists (
      select 1 from public.products p where p.id = product_id and p.active and p.deleted_at is null
    )
  );
create policy "admins can read all variants"
  on public.product_variants for select to authenticated
  using ((select private.current_user_has_role('ADMIN')));
create policy "approved seller can insert own variants"
  on public.product_variants for insert to authenticated
  with check (
    exists (
      select 1 from public.products p
      join public.seller_profiles sp on sp.id = p.seller_id
      where p.id = product_id
        and sp.user_id = (select auth.uid())
        and sp.status = 'APPROVED'
        and (select private.current_user_has_role('SELLER'))
    )
  );
create policy "approved seller or admin can update variants"
  on public.product_variants for update to authenticated
  using (
    (select private.current_user_has_role('ADMIN'))
    or exists (
      select 1 from public.products p
      join public.seller_profiles sp on sp.id = p.seller_id
      where p.id = product_id
        and sp.user_id = (select auth.uid())
        and sp.status = 'APPROVED'
        and (select private.current_user_has_role('SELLER'))
    )
  )
  with check (
    (select private.current_user_has_role('ADMIN'))
    or exists (
      select 1 from public.products p
      join public.seller_profiles sp on sp.id = p.seller_id
      where p.id = product_id
        and sp.user_id = (select auth.uid())
        and sp.status = 'APPROVED'
        and (select private.current_user_has_role('SELLER'))
    )
  );

create policy "users manage their own cart"
  on public.carts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "users manage their own cart items"
  on public.cart_items for all to authenticated
  using (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid()))
  );

create policy "customers and admins can read orders"
  on public.orders for select to authenticated
  using (
    customer_id = (select auth.uid())
    or (select private.current_user_has_role('ADMIN'))
  );
create policy "customer or assigned approved seller can read item rows"
  on public.order_items for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = (select auth.uid())
    )
    or exists (
      select 1 from public.seller_profiles sp
      where sp.id = seller_id and sp.user_id = (select auth.uid()) and sp.status = 'APPROVED'
    )
    or (select private.current_user_has_role('ADMIN'))
  );
create policy "customers and admins can read shipments"
  on public.shipments for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and o.customer_id = (select auth.uid())
    )
    or (select private.current_user_has_role('ADMIN'))
  );

create policy "quote owner or admin can read quote"
  on public.corporate_quotes for select to authenticated
  using (
    requester_id = (select auth.uid())
    or (select private.current_user_has_role('ADMIN'))
  );
create policy "authenticated customers can submit quotes for self"
  on public.corporate_quotes for insert to authenticated
  with check (requester_id = (select auth.uid()));

create policy "store policy is publicly readable"
  on public.store_policy for select to anon, authenticated
  using (id = 'main');

create policy "owner can read own upload metadata"
  on public.custom_uploads for select to authenticated
  using (owner_user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('custom-uploads', 'custom-uploads', false, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;