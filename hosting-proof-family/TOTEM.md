# Folder Totem: hosting-proof-family

Created: 2026-12-03T20:20:17.810Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- deploy
- docs
- sql
- src
- tests

## Append Log


## 2026-12-07 — MariaDB API test suites (Claude Code, Verus)
- `tests/mariadb-api/run.sh` runs the real `deploy/cpanel-staging/api/index.php` against a throwaway MariaDB 11.4 in Docker (runtime user limited to SELECT/INSERT/UPDATE/DELETE) and drives it over HTTP. Needs bash, curl, Docker and PHP 8 (`pdo_mysql` and `mbstring` are loaded from PHP's ext folder if not enabled). Exits non-zero on any failure and removes the container and server when done.
- Suites: `child_age_check.sh` (32 checks; starts from the schema without `mariadb114_child_age_check.sql`, seeds old-style child logins, then applies it) and `managed_child.sh` (36 checks; full schema). Shared helpers in `lib.sh`.
- When adding a `sql/mariadb114_*.sql` file, add it to `BASE_SQL`/`ALL_SQL` in `run.sh` in production order.
- Not run in CI. `tests/run_tests.php` is the separate SQLite authorization suite.

### 2026-12-10 — Codex isolated Play catalog correction (local candidate)
- Prepared against server base7e57647519dde566f2b78b75f52db7fc2199114c in G:/AEGIS_COMMERCIAL_APP_REPOS/familyhub-codex-play-server-20261210; shared Verus native/web checkout untouched.
- Launch and Google verification share a strict nested product/base-plan/offer predicate. null means no offer; launch/verify offer comparison is exact null-or-string equality. Flat legacy config maps fail closed and must be migrated before deploying this candidate. Template remains disabled/empty; no live configuration changed.
- Existing family ownership, token cardinality, locking, grants, acknowledgement and RTDN paths retained. Pure predicate cases and bounded client recheck pass; full real MariaDB/API Play-suite evidence is recorded separately before handoff. No commit, push, merge, deploy, phone install or Play activation performed.
