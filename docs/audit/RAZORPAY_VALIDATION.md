# Handicraft Razorpay Validation

**Status:** STATIC IMPLEMENTATION REVIEW PASS; TEST-MODE EXECUTION BLOCKED.

## Implemented Controls

- Razorpay order creation uses server-side catalog checkout evaluation.
- Test credentials create sandbox payment intent state.
- Live verification requires HMAC-SHA256 signature match.
- Verification fetches the Razorpay payment resource.
- Order ID, amount, currency, and captured status are checked.
- Payment capture is executed through `capture_checkout_payment`.
- Repeated capture checks the existing payment intent status and payment ID.
- Pending order state is hidden from ordinary RLS reads.

## Not Verified

- Live sandbox order creation.
- Browser payment completion.
- Invalid signature rejection in the deployed function.
- Failed payment handling.
- Webhook replay with repeated provider event IDs.
- Full prepaid capture.
- Hybrid 30/70 capture and COD balance state.
- Cross-customer payment session isolation.

## Safety Boundary

No real Razorpay credentials or live charges were used.
Only dedicated Razorpay test credentials and staging checkout sessions are suitable for continuation.
