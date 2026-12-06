# Folder Totem: supabase

Created: 2026-12-01T11:48:31.558Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- .temp
- migrations
- tests

## Append Log


## 2026-12-06 — PR #11 / #12 (Claude Code, Verus)
- `migrations/20261206000100_managed_child_profiles.sql` adds `family_members.managed` and `family_invites.age_confirmed_13_plus`, recreates `create_family_invite(target_family_id, invite_role, invite_name, invite_email, child_is_13_plus boolean default false)` and adds `add_child_profile(target_family_id, child_name) returns uuid`.
- A child invite now requires `child_is_13_plus = true`; children under 13 are managed profiles: an `auth.users` row with no email, password or identity, so they cannot sign in.
- The migration revokes pending unconfirmed child invites before adding a `NOT VALID` check constraint; existing child accounts were not age-checked.
- Known gap: removing a managed child leaves its `auth.users` row behind.

## 2026-12-07 — Managed child removal cleanup (Claude Code, Verus)
- `migrations/20261207000100_managed_child_cleanup.sql`: an `after delete` trigger on `family_members` (`private.delete_orphaned_managed_child`) deletes a managed child's `auth.users` row once it has no membership left, whether an adult removed the child or the family was deleted. Child data in tables referencing `auth.users` cascades or is set null (chores are unassigned). Supersedes the "orphaned auth.users row" gap noted on 2026-12-06.
- The trigger only deletes users with no email, empty password, no identities and `raw_app_meta_data.managed_child_profile = true`. The migration also removed already-orphaned managed profiles.
