# Handicraft RLS and Authorization Audit

**Status:** Static and migration checks pass; live authenticated-session testing remains outstanding.

## Static Findings

- RLS is enabled for profiles, roles, seller profiles, products, variants, carts, cart items, orders, shipments, order items, payment intents, webhook events, quotes, policy, subscribers, and uploads.
- Profile reads are restricted to the owner or Admin.
- Cart and cart-item policies are scoped through `auth.uid()`.
- Orders are visible only to their customer or an Admin.
- Order-item reads include assigned approved sellers.
- Pending-payment orders are excluded from customer and seller order reads.
- Public anonymous reads are limited to active products, variants, and store policy.
- Role checks use a security-definer helper with `search_path = ''`.
- The Edge Function performs AAL2 checks for admin operations and seller photo access.

## Unit-Test Evidence

RBAC unit tests pass for customer, approved seller, pending seller, unverified seller, and admin actors.

Tests prove:

- Customers cannot read another customer's order.
- Pending and unverified sellers cannot manage products.
- Sellers cannot manage another seller's SKU.
- Sellers cannot update another seller's orders.
- Admin operations require Admin role.

## Live Testing Required

The following remain NOT TESTED:

- Customer A versus Customer B with real Supabase JWT sessions.
- Seller A versus Seller B product and order isolation.
- Real MFA/AAL2 rejection behavior.
- Anonymous access to protected tables.
- Private storage object access and signed URL authorization.
- Cross-role multi-session behavior.

## Remaining Work

The dedicated staging project and migrations are available, but disposable customer, seller, and admin sessions have not been used to prove live RLS or MFA behavior. No SQL inspection or repository unit test is counted as proof of live authorization.
