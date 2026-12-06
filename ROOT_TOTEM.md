# AEGIS Root Totem

Created: 2026-12-01T11:48:31.442Z

## For New AI Agents

AEGIS Totem is the repository's shared memory and coordination layer. Start every task by reading this Root Totem for repo-wide orientation, then read the nearest folder `TOTEM.md` before editing inside that folder. If you need active handoffs, uncertainty, or model-to-model messages, use your own lane under `.aegis/lanes/` instead of treating chat history as the only source of truth.

Write durable updates append-only. Use lanes for working notes and coordination, and append verified facts, decisions, risks, and completed changes to the relevant Root or Folder Totem after the work is checked. Do not rewrite or delete historical entries; corrections and supersessions are added as new records so future agents can see the lineage of what changed and why.

## Purpose

This repository uses AEGIS Totem for append-only repo continuity and agent coordination.

## Operating Rules

- Read the relevant Totem before working.
- Use an agent lane for working notes and messages.
- Append verified updates after work.
- Never rewrite or delete historical entries.

## Append Log


### 2026-12-03 — Namecheap Shared cPanel Staging Release Packaging (`familyhub-connect.online`)
- Added thin PHP front controller `hosting-proof-family/deploy/cpanel-staging/api/index.php` (`/api/health` + JSON `404` for unknown `/api/*` routes; loads outside-webroot `config/fhc-staging.php`).
- Added `hosting-proof-family/deploy/cpanel-staging/package-release.ps1` to build the Vite SPA, exclude draft `privacy/` and `terms/` in staging mode, inject canonical host into `.htaccess`, bundle `/api/index.php`, and emit a `.zip` + `.sha256` checksum.
- Verified: `npm run typecheck` (PASS), `npm run test:unit` (5/5 PASS), `test-verify-staging-routing.ps1` (14/14 PASS), `php -l api/index.php` (PASS), and packaged `fhc-staging-20261203-1323.zip` for `staging.familyhub-connect.online`.
