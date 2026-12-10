# CLAUDE.md — Handicraft Project Memory & Engineering Constitution

> **Project:** Handicraft — Indian Handcrafted Gifting Marketplace & Boutique Storefront  
> **Architecture:** Vite 8 SPA + React 19 + TypeScript + Tailwind CSS + Supabase Auth/PostgreSQL/Storage/Edge Functions; optional provider integrations include Upstash Redis, Google Maps/Gemini, OpenRouter, Razorpay, and Shiprocket.
> **Roles:** Multi-role RBAC (`ADMIN`, `CUSTOMER`, `SELLER` — users may hold multiple roles simultaneously via `user_roles`)

---

## 1. Non-Negotiable Governance Rules

1. **Architect vs. Builder (Golden Rule 1):** Never alter accepted ADRs (`/docs/decisions/`), payment/COD policies, or DB schema boundaries without architect sign-off.
2. **6-Step Delivery Loop:** Every change follows `Plan → Review → Branch → Verify → Diff → Record`. Keep PRs focused (<300 lines of logic per PR) with raw test/lint/typecheck output attached.
3. **Server-Authoritative Enforcement (Golden Rule 8):** Never trust client-supplied prices, shipping fees, `codEligible`, `role`, `sellerId`, or gift-box slot totals. Pure policy logic lives in `/src/domain/**`; hosted enforcement lives in `/supabase/functions/storefront-api/index.ts`.
4. **Migrations-Only Database:** Zero manual production DB edits. Every schema change goes through timestamped SQL migrations in `/supabase/migrations/`, using UUIDv4 PKs, indexed FKs, integer paise amounts, and soft deletes (`deleted_at`) where applicable.
5. **No Custom Crypto & Strict RBAC:** Use Supabase Auth and the Edge Function's bearer-token actor resolution. Protected routes must enforce ownership and role boundaries; unauthorized access to another customer's order or seller's SKU/order-item MUST return `404 Not Found`.

---

## 2. Domain Invariants (Handicraft Commerce Rules)

### Multi-Role RBAC (`ADMIN`, `CUSTOMER`, `SELLER`)
- Roles are stored in `public.user_roles(user_id, role)` — never read from client-writable `user_metadata`.
- A single user can hold multiple roles (e.g., `CUSTOMER` + `SELLER`). UI exposes a clean role/workspace switcher only for granted roles.
- **`SELLER`** write access requires `seller_profiles.status === 'APPROVED'` and strict `seller_id` ownership scoping.
- **`ADMIN`** routes and **`SELLER`** payout/bank mutations require MFA (`aal2`).

### Mixed Cart & Pin-Code Delivery ETA
- Every SKU/variant defines `fulfillmentType` (`READY_TO_SHIP` | `MADE_TO_ORDER`) and `craftingLeadDays`.
- Default mixed-cart mode: **Consolidated Delivery** = `Today + max(craftingLeadDays) + shiprocketTransitDays`.
- Opt-in mixed-cart mode: **Split Shipment** = separate `READY_TO_SHIP` and `MADE_TO_ORDER` quotes & delivery windows, dual shipping charges computed server-side.
- Pin-code serviceability cached in Upstash Redis by `eta:{originPincode}:{destPincode}:{weightSlab}` (6h TTL).

### COD Restrictions & RTO Protection
- `finalCodEligible = shiprocketPin.codAvailable && !cartHasCustomizableOrGiftBox`.
- Any cart with `isCustomizable = true` or a Custom Gift Box forces `codEligible = false` server-side.
- Client payloads attempting `paymentMethod: "COD"` on ineligible carts MUST return `400 Bad Request` (Security Checks #7 & #33).
- If Hybrid Partial Deposit mode is enabled for hampers `> ₹1,500` (30% non-refundable UPI upfront + 70% COD), track both as two linked `payment_intents` rows inside one ACID order transaction.

### Gift Box Builder & Composite Cart Keys
- Gift-box items define `giftBoxEligible: boolean` and `giftBoxSizeSlot: 'TINY' | 'SMALL' | 'MEDIUM' | 'LARGE'` (`TINY=1`, `SMALL=1`, `MEDIUM=2`, `LARGE=3`; Classic Lavender Box capacity = `6` slot points).
- Cart line items are uniquely keyed by:
  `SHA-256(productId + variantId + canonicalJson(customizationPayload) + giftBoxGroupId)`
- User-uploaded hamper/frame photos MUST pass server-side MIME, file-size, and **magic-byte** validation (Security Check #5), have EXIF metadata stripped, and be stored in a **private Supabase Storage bucket** served strictly via short-lived signed URLs gated by ownership checks.

---

## 3. Repository Boundaries

```text
/docs/decisions/       # Accepted ADRs (001–005)
/docs/system-design.md # RADIO spec, RBAC matrix, DB schema, Mermaid diagrams
/src/components/       # React storefront and feature UI
/src/context/          # Supabase auth, roles, profiles, orders, and workspace state
/src/domain/           # Pure catalog, cart, checkout, RBAC, offer, and rate-limit policies
/src/lib/              # Browser Supabase client and API wrapper
/src/server/           # Import-safe provider helper functions and tests
/supabase/functions/   # Supabase Edge Function API and provider integrations
/supabase/migrations/  # Ordered PostgreSQL schema and RLS migrations
```

---

## 4. Universal Verification Prompt (0.4 — Run Before Every PR / Merge)

Before marking any task complete, verify and paste raw output for:
1. `npm run typecheck` — zero TypeScript errors.
2. `npm run lint` — zero ESLint / boundary violations.
3. `npm run test` — unit & integration tests green (including RBAC `404` isolation, COD tamper rejection `400`, composite cart key hashing, gift-box slot validation, and webhook replay idempotency).
4. Security spot-check: zero secrets in client bundle, zero PII in Redis/CDN shared cache, `Cache-Control: private, no-store` on `/cart`, `/checkout`, `/account`, `/seller`, `/admin`, `/orders/*`.
