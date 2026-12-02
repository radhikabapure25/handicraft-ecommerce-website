create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

alter table public.wishlists enable row level security;

drop policy if exists "users can read their own wishlist" on public.wishlists;
create policy "users can read their own wishlist"
  on public.wishlists for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "users can insert their own wishlist" on public.wishlists;
create policy "users can insert their own wishlist"
  on public.wishlists for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "users can delete their own wishlist" on public.wishlists;
create policy "users can delete their own wishlist"
  on public.wishlists for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, delete on public.wishlists to authenticated;
grant all privileges on public.wishlists to service_role;
grant execute on all functions in schema public to service_role;
