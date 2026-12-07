# Production Readiness

Family Hub Connect runs on a PHP 8.5 API with MariaDB 11.4 on cPanel hosting
(`hosting-proof-family/deploy/cpanel-staging/`). Staging is live at
`staging.familyhub-connect.online`; the main domain shows a coming-soon page
until launch.

## Current Gates

- [x] Archived older code for provenance.
- [x] Deterministic local UI behavior with model integration off.
- [x] Runtime error boundary.
- [x] Lint, production build, unit and prototype browser tests in CI.
- [x] PHP API tests against MariaDB 11.4 in CI (`hosting-proof-family/tests/mariadb-api/`).
- [x] Staging on cPanel with its own subdomain and SSL certificate.
- [ ] Production database and launch steps. See `docs/PRODUCTION_SETUP.md`.
- [ ] Legal review of the privacy policy and terms, children's data rules and retention.
- [ ] Endpoints for the modules that are still previews: Family Bank and loans, Accountability, Creator Studio, and media uploads.

## Boundary

The application must not claim production readiness until real authentication,
persistent storage, authorization, privacy controls and a tested deployment
environment are present. The local mock sign-in flow is for development and
browser tests only.
