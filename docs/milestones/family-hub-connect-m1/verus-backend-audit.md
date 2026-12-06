# Family Hub Connect · Milestone 1 · Verus backend audit (baseline)

- Owner: Verus (backend engineering)
- Baseline: `main` at `aae1a73`. The worktree HEAD matched it and was clean when the audit started.
- Scope: sign-in, family creation, invite redemption, membership roles, chore permissions.
- Method: static review of `supabase/migrations/*.sql` and `supabase/tests/database/*.sql`. No hosted project was touched.
- Status: **static audit complete; executable verification blocked** (see "Run status").

## Run status (updated)

- Rancher Desktop engine is up (`docker context ls`: default → `npipe:////./pipe/docker_engine`, server 29.5.3). `npx supabase start` brought up the local stack (DB `127.0.0.1:54322`, API `127.0.0.1:54321`).
- `npm run test:db`: **PASS**. 6 files, 149 tests. The new outsider-isolation file (`supabase/tests/database/family_outsider_isolation.test.sql`, 21 tests) passes, with adult positive controls before the outsider checks.
- Finding 1 below is closed by that file.
- Architect rulings applied (second pass):
  - Finding 2 (creator visibility): migration `20261109000100_creator_transfer_and_bootstrap_visibility.sql`. The creator reads the family row only while it has no members (the app's insert-then-read bootstrap needs this). When the creator is removed or demoted, the creator position moves to the earliest remaining adult. Covered by `family_creator_transfer.test.sql` (18 tests).
  - Finding 3 (email-less invites): approved for the pilot; no change.
- `supabase db reset` applied all migrations in order on a fresh database, including the new one. `npm run test:db`: PASS, 7 files, 167 tests.

## Migration chain (what the milestone depends on)

| Migration | Effect on the milestone |
|---|---|
| `20260920000100_family_core` | Tables `families`, `family_members`, `chores`, `rewards`; first-pass RLS (any member can write). Superseded below. |
| `20260920000200_lockdown_family_membership_rpc` | Revokes EXECUTE on `public.is_family_member` from roles. |
| `20260920000300_allow_family_creator_membership` | Creator may insert themself into a family. Superseded by bootstrap policy. |
| `20260924000400_role_aware_family_rls` | Moves helpers to `private`; adults-only writes on members, chores, rewards; keep-one-adult trigger; chore-assignee trigger; `set_chore_completed` RPC for children. Drops `public.is_family_member`. |
| `20260924000500`, `…000600`, `20260925000700` | Audit and rate-limit triggers; they use `private.*` helpers. No direct family-access policy change found for the milestone path. |
| `20260925000800_family_invites` | `create_family_invite` (adults only), `accept_family_invite` (code, email, expiry, one-family rule, 10 attempts / 10 min), drops `family_members_adult_insert` so people join only by bootstrap or invite. |

Active membership write paths after the chain:
1. Creator bootstrap: self, as `adult`, into a family with no members.
2. Invite redemption through `accept_family_invite` (security definer).
3. Adult update and delete on `family_members`, with `keep_one_adult` guarding the last adult.

## Expected backend behavior (for Codex's fixtures)

- Adult creates a family, bootstraps as first adult, creates an invite with role `child`.
- Child redeems the code and gets a `family_members` row with role `child`, and only that role.
- Child can read members and chores of that family; child can complete their own or an unassigned chore through `set_chore_completed`; child cannot write chores, rewards or members directly.
- Outsider (no membership) sees no chores; cannot complete a chore; cannot list invites.
- Revoked, used, expired, email-mismatched and over-rate-limit invites are refused.

## Existing coverage (what the pgTAP files already assert)

- `family_rls.test.sql` (plan 24): bootstrap, adult-only inserts, child restrictions, child chore completion, stranger sees no chores, stranger cannot complete a chore.
- `family_invites.test.sql` (plan 20): invite creation, code format, email lock, revoke, role immutable, outsider cannot list invites, non-member cannot create invites, redemption, reuse refused, expiry, already-in-family refused.

## Findings

Severity is my judgment from reading the SQL; none has been reproduced by running it.

1. **Test gap (medium).** No assertion that an outsider cannot read `family_members`, `families`, `rewards` or `family_invites` rows of a family. The stranger is only checked against `chores` and `set_chore_completed` in `family_rls`. This is the "outsider cannot read" half of the milestone and should be added before the milestone is called verified.
2. **Visibility after leaving (low).** `families_member_select` also allows `created_by = auth.uid()`. A creator who is later removed from the family can still read the family row. Not an outsider path, but it is more than membership grants. Decide whether this is intended.
3. **Email-less invites (low, by design).** An invite without an email is redeemable by anyone holding the code. Code entropy is 32^10. The rate limit is per user, so one person can make many accounts to try codes. Confirm this is acceptable for the pilot.
4. **Not checked (open).** I did not verify the migrations apply cleanly in order on a fresh database, the `extensions` schema placement of `gen_random_bytes`, or the grants the Supabase Data API applies by default (`auto_expose_new_tables`). These need a local run.

## Fixture setup for Codex

Synthetic users (already in the pgTAP files, reusable as seed):

| Role | id suffix | Email |
|---|---|---|
| Adult (creator) | `…000a` | parent@test.local |
| Child (invited) | `…000b` | kid@test.local |
| Other child | `…000c` | other@test.local |
| Outsider | `…000d` | stranger@test.local |

Family id `10000000-0000-0000-0000-000000000001`.

## Next steps (Verus)

1. Start Docker and run `npm run test:db` on this worktree; record the pass count against plans 24 and 20.
2. Add outsider read/write assertions for `family_members`, `families`, `rewards`, `family_invites`.
3. Decide with Tracey on finding 2 (creator visibility) and finding 3 (email-less invite policy).
4. Post acknowledgment and branch status to `Family Hub Connect Messages` (not done yet; see below).

## Acknowledgment

Not posted to the shared Drive folder. Posting is an outward-facing action, so it waits for Tracey's go-ahead. Draft acknowledgment: "Verus acknowledges Milestone 1 backend scope. Baseline `aae1a73`. Worktree `claude/aegis-family-hub-connect-review-df008f`, clean. Static audit written at `docs/milestones/family-hub-connect-m1/verus-backend-audit.md`. Executable pgTAP run pending Docker."
