# Handicraft Handover

**Last verified:** 2026-12-01
**Repository:** `radhikabapure25/handicraft-ecommerce-website`
**Working branch:** `feat/supabase-edge-migration`

For setup, architecture, environment variables, test commands, and deployment guidance, see [README.md](./README.md).

## Current status

- The active MVP architecture is Vite + React + Supabase.
- Local typecheck, lint, domain tests, production build, five public Playwright smoke tests, and `npm audit` passed before the latest cancellation-rule changes; rerun verification before pushing.
- The dedicated staging database had its first five repository migrations applied. The new order-cancellation migration is local and must be applied and validated on staging.
- Customer/admin order cancellation is now implemented in the feature branch with atomic status checks and pending-payment invalidation; a gateway capture observed after cancellation remains unconfirmed and requires support-led refund handling.
- The latest staging `storefront-api` health request returned `404 NOT_FOUND`: the function is not deployed/available at its expected endpoint.
- Authenticated RLS/MFA sessions, Razorpay sandbox and webhook replay, private upload retrieval, and other external integrations still need live staging validation.
- No production migration or deployment has been performed.

## Immediate sequence

1. Review the branch diff and secret exclusions, then commit and push the intended changes to the feature branch.
2. Deploy `storefront-api` to the verified staging project. Keep all service/provider secrets in Supabase, not in browser-visible Vite variables.
3. Confirm `/api/health` returns HTTP 200 and test CORS, authentication, and API-backed flows from the staging frontend.
4. Validate customer/seller/admin isolation, MFA, private upload access, and Razorpay test-mode/replay behavior.
5. Configure Vercel Preview with staging-only browser variables and validate the deployed preview before production.
6. Require explicit owner approval before any production change or promotion.

## Important safety notes

- `.env` and `.env.test` are ignored by Git; commit only placeholders in `.env.example`.
- The previously exposed Firebase key was revoked. The current implementation uses Supabase.
- Never put a Supabase service-role key, Razorpay secret, webhook secret, or other private credential in a `VITE_*` variable.
- Verify the target Supabase project before every hosted command. Do not run `db reset` against a hosted project.
