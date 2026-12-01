# Handicraft E2E Test Report

**Status:** PUBLIC STOREFRONT SMOKE SUITE PASS.

Playwright and Chromium are configured locally.
The suite ran 5 tests successfully against the production Vite build served on `127.0.0.1:4173`.

## Verified Local Coverage

- Boutique storefront and catalog search.
- Product details opening and closing.
- Shopping bag opening and closing.
- Customer helpline opening and closing with semantic dialog coverage.
- Mobile 375px viewport and horizontal overflow.

## Remaining Coverage

- Customer signup/login.
- Product browsing and detail.
- Bag persistence.
- Gift-box builder and capacity rejection.
- PIN-code checking.
- Checkout and payment sandbox.
- Order history.
- Seller onboarding and approval.
- Seller SKU management.
- Seller fulfillment.
- Admin seller approval/suspension.
- Admin store-policy changes.
- MFA-sensitive operations.

## Safe Execution Requirement

E2E execution requires an isolated staging frontend and Supabase project with disposable test identities.
It must not run against production.
