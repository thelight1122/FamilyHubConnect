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
