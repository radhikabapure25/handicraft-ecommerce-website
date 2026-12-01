# Handicraft Production Readiness

**Overall status:** NOT YET PRODUCTION CANDIDATE.

## PASS Locally

- Frontend production build.
- TypeScript typecheck.
- ESLint.
- 28 unit/integration tests.
- 5 public storefront Playwright smoke tests.
- Dependency audit with 0 npm vulnerabilities.
- Legacy Firebase residue removal.
- Active Supabase architecture documentation.

## BLOCKED

- Staging Edge Function deployment and health check.
- Live RLS isolation.
- Razorpay test-mode verification.
- Authenticated customer/seller/admin E2E journeys.
- External provider integrations.
- Backup/restore verification.
- Production monitoring and alerts.
- Load testing.
- Production deployment approval.
- Domain/DNS/hosting verification.
- Production environment configuration and deployment.

## Required Before Production

1. Deploy the Edge Function to the verified staging project and confirm `/api/health` returns HTTP 200.
2. Execute real JWT/RLS and MFA tests.
3. Verify Razorpay sandbox flows and webhook replay.
4. Run authenticated customer/seller/admin E2E journeys.
5. Verify private uploads and signed URLs.
6. Configure production secrets and least-privilege access.
7. Backup production and prove recovery.
8. Configure monitoring, error alerts, uptime checks, and logs.
9. Complete legal/privacy review.
10. Obtain explicit owner approval before production launch.
