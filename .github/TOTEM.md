# Folder Totem: .github

Created: 2026-12-01T11:48:31.463Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- workflows

## Append Log


## 2026-12-06 — PR #11 / #12 (Claude Code, Verus)
- `workflows/ci.yml` pins `runs-on: ubuntu-24.04`. Playwright cannot install Chromium on the ubuntu-latest 26.04 image; do not unpin without checking that.
- CI pins Supabase CLI 2.117.0 and fails if generated types differ from `src/types/database.ts`. Regenerate types with that exact CLI version (newer CLIs produce a different file).
- `eslint.config.js` ignores `hosting-proof-family/deploy/cpanel-staging/out` and `docs/avatar-studio-snippet`.

## 2026-12-07 — MariaDB API job (Claude Code, Verus)
- `workflows/ci.yml` job `mariadb-api` runs the production backend (PHP API on MariaDB 11.4) via `hosting-proof-family/tests/mariadb-api/run.sh`. PHP comes from `shivammathur/setup-php@v2` at 8.5 with pdo_mysql and mbstring, matching cPanel staging. `run.sh` starts its own MariaDB container with `docker run`, so the job needs Docker on the runner (ubuntu-24.04 has it).
- First passing run: 47902759766 (2026-12-07), 32/32 and 36/36.
- First full run on `main`: 47904701204 at `62e6dd7` (2026-12-07), all jobs green. Note: `concurrency.cancel-in-progress` cancels an older `main` run when a newer merge lands, so a cancelled `main` run during back-to-back merges is expected, not a failure.

## 2026-12-07 — Supabase removed (Claude Code, Verus)
- The `database` job (local Supabase, `supabase test db`, type diff, `test:e2e:live`) is removed with `supabase/`, `e2e-live/` and `playwright.live.config.js`. The project runs only on the PHP API with MariaDB; backend coverage is the `mariadb-api` job. The live-browser notes above are history.
