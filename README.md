# Handicraft

Handicraft is a React storefront concept for Indian handmade gifts. It combines a curated catalog and interactive shopping experience with a Supabase-backed foundation for authentication, seller workspaces, orders, checkout, and private uploads.

> **Deployment status:** The frontend builds locally and the public storefront smoke tests pass. The staging database migrations have been applied, but the live `storefront-api` Edge Function health check currently returns `404 NOT_FOUND`. Backend-dependent workflows are not ready for production until the function is deployed and verified. See [Current verification](#current-verification).

## Features

- **Curated storefront:** 20 sample products across bouquets, crochet, ceramics and candles, hampers, and keepsakes.
- **Product discovery:** catalog search, product details, offer landing pages, and an editorial journal.
- **Personalized gifting:** a 3D gift-box studio, product customization, gift notes, and cart persistence.
- **Commerce rules:** composite cart keys, gift-box capacity validation, mixed-cart delivery estimates, and server-side checkout validation.
- **Payment options:** payment UI for Razorpay-supported rails, COD restrictions, and an optional hybrid deposit policy. Live payment processing requires configured Razorpay test credentials and a deployed backend.
- **Multi-role workspaces:** customer, seller, and admin experiences, with server-side authorization intended to enforce role and ownership boundaries.
- **Additional experiences:** PIN-code delivery checks, artisan map, notifications, corporate gifting, and customer helpline.

The local catalog and UI are not proof that hosted inventory, courier estimates, payments, or every provider integration is live.

## Technology

- Vite 8, React 19, and TypeScript
- Tailwind CSS 4, Lucide, Motion, and Three.js
- Supabase Auth, PostgreSQL, Row Level Security, Storage, and Edge Functions
- Optional provider integrations for Razorpay, Upstash Redis, Google Maps, Gemini, and OpenRouter. Their code paths are feature-specific, but live provider execution requires credentials and hosted staging validation.
- Playwright for public storefront browser smoke tests

## Repository layout

```text
src/
  components/       Storefront and feature UI
  context/          Authentication and workspace state
  domain/           Catalog, cart, checkout, RBAC, offers, and rate-limit logic
  lib/              Supabase browser client and API wrapper
  server/           Server-side provider helpers
supabase/
  functions/        Edge Function API and image privacy helpers
  migrations/       Ordered PostgreSQL migrations
e2e/                Public storefront Playwright tests
docs/audit/         Validation and readiness reports
```

## Requirements

- Node.js 22 (CI uses Node 22)
- npm
- A Supabase project for hosted authentication and backend features
- Docker Desktop or Podman only when running the local Supabase stack
- Supabase CLI 3.4.0 for local database and function workflows

## Local frontend setup

1. Install dependencies:

   ```powershell
   npm ci
   ```

2. Create the local browser environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Set the browser configuration values in `.env`:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   VITE_GOOGLE_MAPS_API_KEY=
   VITE_GOOGLE_MAPS_MAP_ID=
   ```

   The Supabase publishable key and Google Maps key are intended for browser use. Apply provider-side restrictions to the Maps key. Do not put a service-role key, payment secret, webhook secret, or other private credential in a `VITE_*` variable. Vite embeds `VITE_*` values into the browser bundle.

4. Start the frontend:

   ```powershell
   npm run dev
   ```

   Vite prints the local URL, normally `http://localhost:5173`.

The storefront UI can render independently of some backend features, but authentication and API-backed flows require valid Supabase configuration and a deployed/served Edge Function.

## Local Supabase setup (optional)

The local Supabase stack requires Docker Desktop or Podman. From the repository root:

```powershell
npx supabase@3.4.0 start
npx supabase@3.4.0 db reset
```

`db reset` resets the **local** database and reapplies the migrations and seed data. Do not use a reset command against a hosted project.

Copy the local function-secret template and fill only credentials needed for local feature testing:

```powershell
Copy-Item supabase/functions/.env.example supabase/functions/.env
npx supabase@3.4.0 functions serve storefront-api --env-file supabase/functions/.env
```

Configure `.env` with the local Supabase URL and publishable key reported by `supabase start`. The function template lists optional provider variables such as Razorpay test keys, Upstash, maps, AI providers, and email webhook settings. Supabase service credentials belong only in the Edge Function runtime. Both `.env` files are ignored by Git.

To stop the local stack:

```powershell
npx supabase@3.4.0 stop
```

## Environment variables

| Variable | Where it belongs | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | Vite/Vercel frontend | Supabase project URL; public |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Vite/Vercel frontend | Supabase browser publishable key; public |
| `VITE_GOOGLE_MAPS_API_KEY` | Vite/Vercel frontend | Optional browser Maps key; restrict it by application/host |
| `VITE_GOOGLE_MAPS_MAP_ID` | Vite/Vercel frontend | Optional Google Maps map ID |
| `APP_ENV` | Edge Function | Controls environment-specific behavior |
| `APP_URL` | Edge Function | Application URL used by server-side integrations |
| `RAZORPAY_KEY_ID` | Edge Function | Razorpay test/live key ID, depending on environment |
| `RAZORPAY_KEY_SECRET` | Edge Function | Private payment verification/order secret |
| `RAZORPAY_WEBHOOK_SECRET` | Edge Function | Webhook signature verification secret |
| `UPSTASH_REDIS_REST_URL` | Edge Function | Distributed rate-limit/cache service |
| `UPSTASH_REDIS_REST_TOKEN` | Edge Function | Private Upstash credential |
| `GOOGLE_MAPS_API_KEY` | Edge Function/provider configuration | Maps integration; apply provider-side restrictions |
| `GEMINI_API_KEY` | Edge Function | Optional Gemini feature |
| `OPENROUTER_API_KEY` | Edge Function | Optional customer-helpline model access |
| `EMAIL_WEBHOOK_URL` | Edge Function | Optional notification integration |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are read by the Edge Function and must be available to its server runtime. Never expose the service-role key in the browser or commit it. The Supabase project provides its own function secrets/configuration; do not copy private values into this README.

## Quality checks

Run the local checks before opening a pull request or deploying:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
npm audit --audit-level=high
```

Available npm scripts:

| Script | Description |
|---|---|
| `npm run dev` | Start Vite development server |
| `npm run build` | Create the static production bundle in `dist/` |
| `npm run preview` | Serve the built bundle locally |
| `npm run typecheck` | Run TypeScript without emitting files |
| `npm run lint` | Run ESLint |
| `npm test` | Run domain, server-helper, and image-privacy tests |
| `npm run test:e2e` | Build in isolated test mode and run Playwright smoke tests |

The Playwright suite tests the public storefront shell only; it does not prove authenticated RLS, checkout, or hosted payment behavior.

## Database migrations

All schema changes belong in timestamped SQL files under `supabase/migrations/`. Use migrations rather than manual production database edits.

- Inspect migration files and target project before any remote operation.
- Use a dedicated staging project first and pass its verified project reference explicitly to CLI commands.
- Apply and validate staging migrations before deploying dependent backend code.
- Never run `db reset` against a hosted project.
- Do not deploy to or mutate production without explicit owner approval.

The staging database had the first five repository migrations applied and reported no pending migrations before the local cancellation migration was added. Apply and validate the new migration on staging before deploying the updated Edge Function. Production was not changed.

## Vercel deployment

This repository is a Vite static frontend. Recommended Vercel project settings:

- **Framework preset:** Vite
- **Root directory:** repository root
- **Install command:** `npm ci`
- **Build command:** `npm run build`
- **Output directory:** `dist`
- **Node.js:** 22

Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to Vercel's **Preview** environment using the staging Supabase project. Configure Production separately only when production backend readiness and approval are complete. Vite values are resolved at build time, so redeploy after changing them.

Vercel deploys only the frontend. Supabase migrations, Edge Functions, and their private secrets are deployed/configured separately in Supabase. After a preview is Ready, check the browser console and network panel, test sign-in and API-backed flows, and verify the function health route before considering production.

## Server-side invariants

- Derive user roles from `public.user_roles`, not client-writable metadata.
- Require approved-seller ownership for seller writes and scope customer/seller records to their owner.
- Customers can cancel only their own `CONFIRMED` or `PENDING_PAYMENT` orders; administrators need AAL2. Cancellation and payment capture lock the order before its payment intent. A cancellation that commits first marks pending intents `FAILED` and later capture/verification returns a conflict without confirming the order. Captured payments are not refunded automatically, including when a confirmed order is cancelled; support must arrange refunds. A late capture after pending cancellation returns a conflict and leaves the order cancelled.
- Recompute prices, shipping, COD eligibility, and checkout totals on the server.
- Reject COD for customizable products and custom gift boxes.
- Validate uploads using size and file-signature checks, strip image metadata, and keep uploaded media private.
- Keep personal and payment responses private and non-cacheable.
- Use rate limiting for protected/high-cost routes.

See [security_spec.md](./security_spec.md) and [docs/system-design.md](./docs/system-design.md) for additional requirements.

The database test suite covers both serialized outcomes for a pending-payment race: cancellation first keeps the order cancelled and invalidates the intent; capture first confirms the order and causes a stale cancellation request to conflict. Run it with `npx supabase@3.4.0 test db` after starting and resetting the local Supabase stack.

## Current verification

Verified locally on 2026-12-01:

- Typecheck and lint pass.
- 30 unit tests pass.
- Production build passes.
- 5 public storefront Playwright tests pass.
- `npm audit --audit-level=high` reports zero vulnerabilities.
- The production build reports a large JavaScript chunk warning; it is non-blocking but should be considered during performance tuning.

Hosted staging status at the same check:

- Five migrations are applied; migration history is synchronized and the database is up to date.
- The staging catalog has 20 active products, 40 active variants, and no orphan variants.
- The `storefront-api` health request returned `404 NOT_FOUND` because the function was not found. Deploy the function to staging and verify HTTP 200 before testing backend-dependent workflows.
- Authenticated cross-tenant RLS, MFA, payment sandbox/replay, and private-upload retrieval still need live staging verification.
- No production deployment has been performed.

See the [audit reports](./docs/audit/) for details and known limitations.
