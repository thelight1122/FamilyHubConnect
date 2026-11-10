# Milestone 2: RLS and migration guidelines (draft, Verus)

Status: draft for review. Derived from the Milestone 1 migrations and tests. Not a spec for Milestone 2 features, which are not yet defined.

## Migrations

1. One migration per concern. Name it `YYYYMMDDHHMMSS_<what>.sql`. Never edit an applied migration; add a new one.
2. Test every migration with `supabase db reset` (applies all migrations in order on a fresh database) and `npm run test:db`. Both must pass before a merge.
3. Do not touch `storage.objects` or other platform-owned schemas from repo migrations. The migration role does not own them. Use the Storage API and bucket settings instead.
4. Use `private.*` helpers for membership checks in policies. Do not expose them through the Data API.

## RLS

1. Default deny. Every new table has RLS enabled and no policies until a policy is written.
2. Membership first: a policy starts from `private.is_family_member(family_id)`, then narrows by role with `private.is_family_adult(family_id)` for writes.
3. Writes are adult-only unless a narrow exception is written as its own function (the child chore-completion pattern in `set_chore_completed`).
4. Creator status is not a read grant after the bootstrap window. The creator reads a family only while it has no members (`families_member_select`). Do not reintroduce `created_by = auth.uid()` as a general read.
5. Every new policy gets a pgTAP test with three actors: an adult member, a child member, and an outsider. Include a denied write for each role that should not write.
6. Deny-by-default tests must read as well as write. An outsider assertion that only checks writes can pass against a table that leaks reads.

## Tests

1. Add a `supabase/tests/database/<feature>.test.sql` file per feature. Use `plan(n)` with an exact count.
2. Give every positive control before the negative assertions, so an empty result cannot pass by accident.
3. Use synthetic identities only (`*@test.local`). Never use real emails or hosted credentials in tests.

## Hosted vs local

- Local and hosted Storage are on different schema generations (see `storage-local-vs-hosted.md`). Storage behavior tests must be run against the environment that will ship, or the difference recorded.
- Do not run test fixtures against the hosted FamilyHubConnect project without explicit approval.

## Open items

- Media upload rules for Milestone 2 (voice memos, Creator Studio assets) need a bucket policy per object path, written as migrations on the database side, and verified with a multipart upload as a member and as an outsider.
