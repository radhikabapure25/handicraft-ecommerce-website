# Implementation Walkthrough

## Active Architecture

The active implementation uses React 19, Vite, Supabase Auth, PostgreSQL, and a `storefront-api` Supabase Edge Function.

### Key Areas

- `src/domain/` - Catalog, commerce, payment rail, RBAC, offer, and rate-limit policies.
- `src/context/AuthContext.tsx` - Supabase auth, roles, profile, orders, quotes, and workspace state.
- `supabase/functions/storefront-api/index.ts` - Authenticated API routes and external integrations.
- `supabase/migrations/` - PostgreSQL schema, RLS policies, catalog cutover, and checkout transactions.
- `src/components/` - Storefront, cart, checkout, gift-box, workspace, blog, and notification UI.

## Security and Commerce Controls

- Composite cart keys include product, variant, canonical customization, and gift-box grouping.
- Gift-box capacity is bounded at six slot points.
- Checkout prices and policy thresholds are recomputed by server-side domain logic.
- Customizable items and custom gift boxes reject COD.
- Razorpay payment verification uses server-side signature validation and idempotent database updates.
- Uploaded images are screened for MIME type, size, and image magic bytes, and metadata is stripped.
- Edge Function routes use distributed Upstash rate limiting and fail closed when abuse protection is unavailable.
- Supabase RLS protects profiles, roles, carts, orders, quote records, and private upload metadata.

## Locally Verified

- `npm run typecheck` - passed.
- `npm run lint` - passed.
- `npm test` - 28 tests passed.
- `npm run build` - passed.
- `npm run test:e2e` - 5 public storefront smoke tests passed.
- `npm audit --audit-level=high` - 0 vulnerabilities.
- CI includes typecheck, lint, tests, build, Supabase CLI startup, and migration reset.

## Hosted Status and Remaining Verification

- All five migrations are applied to the dedicated staging project; migration history is synchronized.
- The latest staging `storefront-api` health request returned `404 NOT_FOUND`; deploy the function to the verified staging project and confirm HTTP 200.
- Exercise authenticated customer, seller, and admin flows and verify RLS isolation with real sessions.
- Verify MFA/AAL2 enforcement, private storage policies, owner-scoped signed retrieval, and Razorpay webhook replay.
- Exercise Upstash, Shiprocket, and other configured provider integrations with staging credentials.
- Validate a Vercel Preview deployment before any production deployment.
- No production migration or deployment has been performed.
