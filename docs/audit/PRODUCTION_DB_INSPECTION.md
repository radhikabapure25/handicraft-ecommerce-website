# Hosted Database Inspection

**Last verified:** 2026-12-01
**Scope:** Read-only hosted checks and migration status
**Production mutations:** None

## Production boundary

- The production Supabase project was identified during the earlier audit.
- No production migration, reset, seed, or other database mutation was performed.
- Production project identifiers and credentials are intentionally not recorded in this public report.
- Do not infer production schema compatibility from the staging migration result.

## Staging status

The dedicated staging project is healthy and has all five repository migrations applied. The remote migration history matches the local migration files, and a subsequent dry run reported that the remote database was up to date.

Read-only staging checks verified:

- 20 active products and 40 active variants.
- Five seed seller profiles and no orphan variants.
- RLS enabled on 16 public application tables.
- Private `customer-uploads` and `custom-uploads` buckets.
- Checkout/auth functions and triggers exist.

`db lint --remote` reported no schema errors. The query for effective table grants returned no rows, which is not conclusive proof that grants are absent. Storage object policies and signed URL access still need direct validation.

## Current backend readiness

The latest request to the expected staging `storefront-api` health endpoint returned HTTP 404 `NOT_FOUND` (`Requested function was not found`). The function must be deployed to the verified staging project and return HTTP 200 before API-backed frontend workflows can be considered live.

## Remaining staging tests

1. Exercise customer-to-customer and seller-to-seller isolation with real Supabase JWT sessions.
2. Verify admin and sensitive seller mutations reject sessions without required AAL2 MFA.
3. Inspect storage object policies and test owner-only upload and signed retrieval.
4. Test checkout transactions, payment-intent state changes, and webhook replay behavior.
5. Configure and test external integrations using sandbox credentials only.

## Safe operating procedure

- Confirm the target project name and project reference in the Supabase dashboard before every hosted operation.
- Use a dedicated staging project for migration previews, migrations, Edge Function deployments, and test identities.
- Review `migration list --remote` and `db push --dry-run --remote` before any staging migration push.
- Never run `db reset` against a hosted project.
- Keep database passwords and service/provider keys in Supabase secret management or a local ignored env file; never paste them into chat or commit them.
- Obtain explicit owner approval before any production change.

## Read-only SQL examples

Use the Supabase SQL editor for read-only inspection. Do not execute DDL, DML, `COPY`, reset, or destructive statements as part of an inspection.

### Migration history

```sql
select version, name
from supabase_migrations.schema_migrations
order by version;
```

### RLS enablement

```sql
select schemaname, tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

### Policies

```sql
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;
```

### Storage buckets

```sql
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by id;
```

### Catalog integrity

```sql
select
  (select count(*) from public.products where active) as active_products,
  (select count(*) from public.product_variants where active) as active_variants,
  (select count(*)
   from public.product_variants v
   left join public.products p on p.id = v.product_id
   where p.id is null) as orphan_variants;
```
