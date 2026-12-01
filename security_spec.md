# Handicraft — Supabase Security Specification

## 1. Core Security Invariants

1. **Multi-Role RBAC:** Roles come only from `public.user_roles`. A client must never assign itself `ADMIN` or approve itself as a `SELLER`.
2. **Approved Seller Enforcement:** Seller writes require an `APPROVED` seller profile owned by the authenticated user.
3. **Customer Isolation:** Customers may read only their own carts and orders. Cross-customer reads return `404` or otherwise expose no resource identity.
4. **Seller Isolation:** A seller may read or mutate only seller-owned products and fulfillment rows.
5. **Admin MFA:** Administrative mutations and seller payout/bank changes require an AAL2 authenticated session.
6. **Server-Authoritative Commerce:** Catalog prices, variants, shipping, COD eligibility, deposit percentages, gift-box capacity, and payment totals are computed or validated server-side.
7. **COD Restriction:** Customizable items and custom gift boxes force `cod_eligible = false` and reject `COD`.
8. **Payment Integrity:** Razorpay HMAC signatures and webhook replay identifiers are validated; order/payment state changes are atomic.
9. **Private Uploads:** Custom images use magic-byte validation, metadata stripping, size limits, and private signed storage access.
10. **PII and Cache Isolation:** No customer PII is stored in shared cache keys or CDN cache responses. Sensitive routes use `Cache-Control: private, no-store`.

## 2. PostgreSQL and RLS Requirements

- Enable RLS on every public user-data table.
- Grant only the minimum API operations required by the Vite client.
- Use the service role only inside the authenticated Supabase Edge Function.
- Expose active products and store policy publicly; keep profiles, roles, carts, orders, payouts, quotes, and private uploads protected.
- Use security-definer helper functions with an empty `search_path` for role checks.
- Keep checkout order, order items, and payment intents in a database transaction.

## 3. Required Negative Tests

1. A customer cannot read another customer's order or upload metadata.
2. A seller cannot read or mutate another seller's SKU.
3. A pending or suspended seller cannot create or update products.
4. A non-admin cannot grant roles or change seller approval.
5. A client cannot substitute catalog prices, shipping thresholds, or hybrid-deposit settings.
6. A COD checkout for customizable or gift-box items is rejected with `400`.
7. A repeated webhook event cannot create duplicate payment or order state changes.
8. Spoofed image MIME types and oversized or malformed images are rejected.
9. The Edge Function fails closed when distributed rate limiting is unavailable or misconfigured.
10. Admin and payout routes reject sessions without AAL2 MFA.
