# Folder Totem: hosting-proof-family/deploy/cpanel-staging

Created: 2026-12-03T20:20:17.326Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- api

## Append Log


## 2026-12-06 — PR #11 / #12 (Claude Code, Verus)
- `out/` is build output and is git-ignored. 726 committed bundle files were removed from the repo; local copies were archived to `G:\AEGIS_COMMERCIAL_APP_REPOS\_archive\fhc-staging-bundles`.
- `api/index.php` adds `POST /api/family/children` (managed child), the 13+ check on child invites, a login guard for a null `password_hash`, and `managed` in the members list. Schema: `hosting-proof-family/sql/mariadb114_managed_child_profiles.sql`. Not yet run against a live MariaDB.

## 2026-12-07 — Managed child removal cleanup (Claude Code, Verus)
- `DELETE /api/family/members/{id}` hard-deletes a managed child (no email, no password, in no other family): its health logs and medications are deleted, chores unassigned, then the `fhc_family_members` and `fhc_users` rows are deleted (ledger, sessions and locations cascade). On any error it rolls back and falls back to the soft removal. Passes `php -l`; still not run against a live MariaDB.

## 2026-12-07 — PHP managed-child flows verified on MariaDB 11.4 (Claude Code, Verus)
- Verified against a real MariaDB 11.4.14 (Docker) with all six `hosting-proof-family/sql/mariadb114_*.sql` files loaded in order (auth_and_core, chores_rewards_invites, family_modules, locations, allowance_ledger, managed_child_profiles), a runtime user limited to SELECT/INSERT/UPDATE/DELETE, and `api/index.php` on PHP 8.5 driven over HTTP. 36/36 checks passed. Supersedes the "not yet run against a live MariaDB" notes of 2026-12-06 and earlier 2026-12-07.
- Covered: 13+ confirmation on child invites; teen joins by invite; managed child created with no email/password and listed as managed; children cannot add profiles or remove members; removing a managed child deletes its user, membership, health logs, medications, allowance entries and location, and unassigns its chores; removing a member with a login stays a soft removal; a forced delete failure rolls back fully and falls back to soft removal; a parent cannot remove themselves.
- Deployment requirement: the API needs PHP's `mbstring` extension (`mb_strlen`, `mb_substr`). Without it, adding a child and allowance entries fail with a fatal error.
- `mariadb114_schema.sql` is a feasibility spike and was not loaded.
