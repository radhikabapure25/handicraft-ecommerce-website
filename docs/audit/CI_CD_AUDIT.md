# Handicraft CI/CD Audit

**Status:** CONFIGURATION PRESENT; REMOTE WORKFLOWS NOT EXECUTED.

## CI Checks

The CI workflow runs:

- npm ci
- TypeScript typecheck
- ESLint
- Unit tests
- Production build
- Dependency audit
- Playwright Chromium install and public storefront E2E smoke tests
- Supabase CLI startup and database reset
- Secret scan workflow via gitleaks

The lint configuration was upgraded to check TypeScript/TSX source using `typescript-eslint`.

## Remaining CI Gaps

- No hosted migration dry-run or staging migration application step.
- No Edge Function deployment test.
- No RLS session test.
- No Razorpay replay test.
- No performance/Lighthouse gate.
- No production deploy workflow.
- No explicit cache-header assertions.

## Secret Handling

The repository `.gitignore` excludes `.env*` except `.env.example`.
The Edge Function environment example contains placeholders only.
GitHub workflows contain no credential values.
