# Handicraft Migration Validation

**Date:** 2026-12-01
**Scope:** Repository migration SQL only
**Hosted execution:** All five migrations are applied to the dedicated staging project. Production was not changed.

## Migration Inventory

1. `20261201093409_initial_handicraft_schema.sql`
2. `20261201105800_add_pending_payment_order_status.sql`
3. `20261201105900_prepare_catalog_cutover.sql`
4. `20261201110000_seed_curated_catalog.sql`
5. `20261201111241_create_checkout_transaction.sql`

## Migration List

All files are ordered by timestamp. No duplicate migration filenames or additional seed SQL files were found.

## Static Findings

### PASS

- Primary keys use UUID or explicit seed UUID values.
- Foreign keys connect profiles, roles, seller records, products, variants, carts, orders, payments, and shipments.
- Integer paise are used for monetary values.
- Core constraints validate prices, quantities, stock, pincode format, and enum values.
- RLS is enabled on public application tables.
- Public catalog and store policy select access is intentionally scoped.
- Customer cart access is scoped through `auth.uid()`.
- Order customer/admin read access is present.
- Pending-payment order rows are hidden from ordinary customers and item reads.
- Storage bucket `customer-uploads` is configured as private with MIME and size restrictions.
- Checkout order and payment-intent inserts are wrapped in a PL/pgSQL function.
- Capture updates lock the payment intent and make repeated capture behavior payment-ID-aware.
- Service-role-only execution grants are configured for checkout RPC functions.

### FINDINGS

1. **Seed seller ownership**
   - `20261201105900_prepare_catalog_cutover.sql` drops `seller_profiles.user_id` not-null and inserts five approved seller profiles with `user_id = NULL`.
   - These seed seller rows are not owner-associated accounts.

2. **Catalog cutover**
   - `20261201105900_prepare_catalog_cutover.sql` adds `catalog_id` but does not appear to backfill existing product records.
   - In a fresh database, the seed migration inserts 20 products successfully after the cutover migration.

3. **Seed consistency**
   - The curated seed creates 20 products and variant rows.
   - Staging inspection verified 20 active products, 40 active variants, and no orphan variants.

4. **Checkout function authority**
   - `create_checkout_order` accepts `p_order`, `p_items`, and `p_payment_intents` JSON.
   - Grants are service-role-only, but this is not enough to prove the Edge Function validates every field; execute-level and unit/database tests are still required.

5. **Pending-payment visibility**
   - Customer and order-item policies exclude `PENDING_PAYMENT` rows.
   - Confirm that buyer still receives pending checkout state through a trusted Edge Function response rather than direct RLS reads.

6. **Webhook deduplication**
   - `webhook_events` provides provider/event uniqueness, but an actual webhook handler replay test is required.

7. **Storage authorization**
   - Bucket privacy is explicit.
   - Private object SQL storage policies and signed-URL behavior need direct staged testing.

## Staging Migration Record

The five migrations were applied to the dedicated staging project. The remote migration history matches the local files, and a subsequent dry run reported the database up to date. For future changes, first verify the staging project reference and review the dry run:

```powershell
npx supabase@3.4.0 login
npx supabase@3.4.0 link --project-ref YOUR_STAGING_PROJECT_REF
npx supabase@3.4.0 migration list --remote
npx supabase@3.4.0 db push --dry-run --remote
npx supabase@3.4.0 db push --remote
```

## Production Boundary

No production migration, reset, or database mutation was performed. Historical discovery and connection errors were resolved by selecting a dedicated staging project and validating it separately.

### Final verdict

**STAGING MIGRATIONS APPLIED AND VERIFIED**

All five migrations were applied successfully to `handicraft-staging`.
The remote migration history matches local versions exactly.
The database is up to date and `db lint` reports no schema errors.

Live staging inspection confirms:

- 20 active products.
- 40 active variants.
- 5 seed seller profiles.
- No orphan variants.
- RLS enabled on 16 public application tables.
- `customer-uploads` and `custom-uploads` private buckets exist.
- Checkout and auth functions/triggers exist.

Remaining checks:

- Storage object policies and signed retrieval behavior.
- Authenticated cross-tenant RLS and MFA tests.
- Edge Function deployment and health check.
- Razorpay test-mode and webhook replay verification.

The Edge Function was not found by the latest staging health request (`404 NOT_FOUND`). Migration success does not mean the application backend is deployed or ready.
