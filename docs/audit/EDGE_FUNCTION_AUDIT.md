# Handicraft Edge Function Audit

**Status:** STATIC REVIEW PASS; STAGING DEPLOYMENT NOT VERIFIED.

## Static Review

The `storefront-api` function includes:

- Supabase bearer-token actor resolution.
- Role lookup from `public.user_roles`.
- Seller-profile approval lookup.
- AAL2 checks for admin operations.
- Distributed Upstash rate limiting.
- Fail-closed behavior when Upstash URL/token is absent or the limiter throws.
- `private, no-store` response cache headers.
- Server-side catalog and checkout evaluation.
- COD rejection.
- Magic-byte upload validation.
- Metadata stripping for JPEG, PNG, and WebP.
- Private Supabase Storage upload.
- Razorpay HMAC-SHA256 signature verification.
- Razorpay payment status verification.
- Service-role-only atomic checkout RPC calls.

## Findings

1. **Positive:** direct payment confirmation does not rely solely on a frontend redirect.
2. **Positive:** live Razorpay payment verification fetches the payment and validates order ID, amount, currency, and captured status.
3. **Positive:** pending order capture RPC is idempotent by payment intent status.
4. **Positive:** private signed photo URLs require actor ownership or relation checks.
5. **Positive:** `/api/auth/*` is intentionally retired and directs callers to Supabase Auth.
6. **Action required:** deploy and test CORS behavior against the actual frontend origin.
7. **Action required:** verify response cache headers at the gateway and CDN.
8. **Action required:** verify the Edge Function fails closed if Supabase service-role configuration is invalid.

## Hosted Deployment

Staging database migrations are complete. The latest request to the staging `storefront-api` health route returned HTTP 404 `NOT_FOUND` (`Requested function was not found`), confirming that the function is not currently available at the expected endpoint. Deploy the function to the verified staging project, check its server-side configuration, then verify health, CORS, authentication, and error behavior before treating the backend as ready.
