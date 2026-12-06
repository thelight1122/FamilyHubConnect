# Folder Totem: supabase/tests

Created: 2026-12-01T11:48:31.560Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- database

## Append Log


## 2026-12-06 — PR #11 / #12 (Claude Code, Verus)
- `database/managed_child_profiles.test.sql` covers managed profiles and the 13+ invite rule.
- Tests that create child invites must pass the confirmation: `create_family_invite(..., null, true)` or `age_confirmed_13_plus = true` on direct inserts.

## 2026-12-07 — Managed child removal cleanup (Claude Code, Verus)
- `database/managed_child_cleanup.test.sql` (8 tests): child removal deletes the user and unassigns chores, adults and users with an email are kept, family deletion removes its managed children, the function is not callable by `authenticated`.
