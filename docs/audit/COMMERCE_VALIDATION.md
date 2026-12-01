# Handicraft Commerce and Checkout Validation

**Status:** UNIT VALIDATION PASS; HOSTED DATABASE VALIDATION BLOCKED.

## Verified Locally

- Unknown and invalid SKUs are handled through domain and migration tests.
- Composite cart keys remain canonical for object key ordering.
- Engravings and private upload paths produce distinct keys.
- 3D gift-box shape, art, title, and subtitle produce distinct keys.
- Gift-box capacity is capped at six slot points.
- Consolidated shipping calculates from maximum crafting lead days.
- Split shipping is calculated as separate ready-to-ship and made-to-order paths.
- COD is rejected for customizable/mixed gift-box carts.
- Hybrid eligibility follows the configured threshold and deposit settings.
- Saturday offers follow IST-aware domain logic.

## Hosting and Integration Not Tested

- Real catalog variant lookup.
- Live stock enforcement.
- Database variant and seller foreign-key consistency.
- Live PIN-code provider serviceability.
- Shiprocket AWB and shipment lifecycle.
- Atomic checkout RPC against PostgreSQL.
- Price recomputation against live database catalog rows.

The repository unit suite covers the core domain but cannot prove live database or courier behavior.
