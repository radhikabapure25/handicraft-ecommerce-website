# Handicraft Initial Repository Audit

**Date:** 2026-12-01
**Branch:** `feat/supabase-edge-migration`

## Status Summary

- Overall baseline: **PASS for local static and unit verification**
- Hosted staging: **BLOCKED**
- Overall assessment: **DEVELOPMENT READY**

## Repository Baseline

Commands executed:

- `npm install`: dependencies restored; npm reported 0 vulnerabilities.
- `npm run typecheck`: PASS.
- `npm run lint`: PASS.
- `npm test`: PASS, 28/28 tests.
- `npm run build`: PASS.
- `npm install` currently reports 0 vulnerabilities.
- The lint configuration was replaced with `typescript-eslint` and now checks active TypeScript/TSX source.
- Legacy Firebase app configuration and Firestore blueprint files were removed.
- The obsolete Firebase ESLint dependency was removed.

Build evidence:

- Vite 8.4.0 transformed 2141 modules.
- 2 bundles exceed 500 kB:
  - Main bundle: 529.53 kB minified.
  - Gift Box 3D Studio: 641.63 kB minified.
- No build failure was reported.

## Working Functionality

- React 19/Vite storefront and route surfaces.
- Persistent cart state.
- 3D gift-box studio.
- Product and catalog domain logic.
- Composite cart hashing.
- Gift-box slot validation.
- Consolidated and split shipment calculation.
- COD restrictions.
- UPI and card validation.
- IST Saturday offer calculation.
- Supabase Auth client integration.
- Supabase Edge Function API wrapper.
- PostgreSQL migrations and RLS policies.
- Private customer-upload storage migration.
- OpenRouter fallback handling.
- Image magic-byte validation and metadata stripping.
- GitHub CI and gitleaks workflow presence.

## Missing or Unverified Implementations

- No Playwright configuration or browser test suite was found.
- No live local Supabase reset was possible on this host because Docker/Podman is unavailable.
- No hosted staging project is identified.
- No migration list/dry-run has been performed against an approved staging project.
- No authenticated RLS test identities exist in repository automation.
- No deployed Edge Function verification has occurred.
- Razorpay test-mode payment and webhook replay remain unverified.
- Upstash, Shiprocket, R2/private upload provider behavior, OpenRouter, Google Maps, and email delivery remain provider-dependent.
- No backup/restore drill or production monitoring setup was found.
- No load test configuration was found.

## Worktree and Change Management

The branch has substantial uncommitted changes, including:

- Legacy `server.ts` deletion.
- Legacy `src/lib/firebase.ts` deletion.
- Supabase migration, Edge Function, and client additions.
- Frontend/auth/domain modifications.
- Playwright snapshot deletions.
- Documentation updates.
- Package dependency updates.

The dirty worktree must not be committed as one unreviewed PR.

## Security Concerns

1. A non-staging hosted Supabase project is discoverable, but it must not be used for validation until owner confirmation identifies it as staging.
2. Seller profiles deliberately permit `user_id = NULL` for seeded catalog ownership.
3. The checkout database function is service-role-only and relies on Edge Function/business-layer authority for trustworthy totals and item data.
4. RLS must be verified with actual JWT sessions; SQL-owner queries are not proof.
5. Administrative MFA and seller payout/bank mutations require end-to-end verification.
6. External provider secrets must remain server-side.
7. The current CI workflow validates local Docker migrations only on a Docker-enabled GitHub runner.
8. No repository Playwright configuration was found.

## Migration Risks

- Five migrations depend on ordered execution.
- The base migration seeds no catalog products; the later cutover/seed migration handles curated data.
- `seller_profiles.user_id` is made nullable in a later migration for seed ownership; this weakens ownership but is likely intended for seed system studios.
- The migration adds `PENDING_PAYMENT` to the order status enum.
- The private upload bucket is inserted by migration rather than a separate storage migration.
- Checkout functions are security-invoker, service-role-only by grants, and do not appear to validate all caller-supplied totals themselves.
- Storage RLS for private uploads is not visibly defined beyond private bucket configuration and upload metadata RLS.

## External Dependencies

- Supabase project and CLI authentication
- Upstash Redis REST credentials
- Razorpay test credentials and webhook secret
- Shiprocket credentials
- OpenRouter key
- Google Maps key
- Email notification webhook
- Private image storage/Supabase Storage

## Baseline Classification

The repository is suitable for staged integration and security validation, but it is not staging validated and not production candidate.
