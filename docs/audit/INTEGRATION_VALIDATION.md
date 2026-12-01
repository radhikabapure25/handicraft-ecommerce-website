# Handicraft Integration Validation

**Status:** MIXED; repository static checks pass, provider execution is BLOCKED.

| Integration | Status | Evidence |
|---|---|---|
| Supabase Auth/PostgreSQL | PARTIAL PASS | Staging project linked; migrations applied; live auth/RLS test sessions remain required |
| Upstash Redis | NOT TESTED | Credentials unavailable |
| Razorpay | NOT TESTED | Test credentials unavailable |
| Shiprocket | NOT TESTED | Credentials unavailable |
| Supabase Storage | NOT TESTED | Private bucket not verified against hosted storage |
| OpenRouter | PARTIAL | Unit fallback behavior passes; live API unavailable |
| Google Maps/Gemini | NOT TESTED | Credentials unavailable |
| Email webhook | NOT TESTED | Webhook unavailable |

No provider success is claimed without a live staging response.
