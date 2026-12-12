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

## 2026-12-07 — Age check for existing child logins (Claude Code, Verus)
- New SQL `hosting-proof-family/sql/mariadb114_child_age_check.sql` (apply after `mariadb114_managed_child_profiles.sql`; safe to run twice): adds `fhc_family_members.age_confirmed_13_plus`, `age_confirmed_at`, `age_confirmed_by_user_id`; marks children who joined from a confirmed 13+ invite as confirmed; signs out every other child login.
- A child login (role child, not managed, active) without the confirmation cannot sign in (403 `age_check_required`) and any existing session is ignored (`FHC_AWAITING_AGE_CHECK_SQL` in `fhc_current_session`).
- `POST /api/family/members/{id}/age` with `decision` `13_plus` (keeps the login, records who confirmed) or `under_13` (removes email and password, makes it a managed profile, deletes its sessions; refused if the account is active in another family). Adults only.
- Invite acceptance copies the invite's 13+ confirmation onto the membership. `/api/family/core` members carry `needs_age_check`.
- The managed-child hard delete now also clears `fhc_family_invites.used_by_user_id`, which a converted profile still holds.
- Verified on MariaDB 11.4.14 (Docker): 32/32 age-check checks starting from pre-change data, plus the 36/36 managed-child suite rerun with all seven SQL files.

## 2026-12-07 — Staging deployed (Claude Code, Verus)
- Bundle `fhc-staging-20261206-1911.zip` (SHA-256 `cff936d0…9cce`) deployed by hand to cPanel staging, served at `https://familyhub-connect.online` (apex; no `staging.` subdomain in DNS).
- Unauthenticated checks: `/api/health` 200 (`env: staging`, PHP 8.5.13, DB reachable); `verify-staging-routing.ps1` 15/15.
- Schema updates and the signed-in flows (age check, under-13 profile, removal) are not yet verified on staging.

## 2026-12-07 — Staging on its own subdomain (Claude Code, Verus)
- Staging now serves at `https://staging.familyhub-connect.online` (same bundle; it was built for this host). Certificate from AutoSSL (SSL.com, to 2027-06-23); a new subdomain serves the host's `*.web-hosting.com` certificate until AutoSSL runs, so run AutoSSL before checking HTTPS.
- Health 200 (`env: staging`, PHP 8.5.13, DB reachable); routing 15/15. Schema updates confirmed applied (owner, phpMyAdmin).
- The apex `familyhub-connect.online` still serves the staging build; it is meant for production.

## 2026-12-07 — Release fhc-staging-20261207-1358 (Claude Code, Verus)
- Built from `main` `9c34d56` (PR #25: direct 13+ child logins; invite accept no longer rewrites a membership). SHA-256 `4a0818ad2bad…9eab61`. No database change. Deployed by Tracey to `staging.familyhub-connect.online`; health 200, routing passed; Tracey's signed-in test passed.
- Before this release, accepting an invite while signed in could overwrite the user's own membership. One staging membership was hit and was restored by hand in phpMyAdmin (role, name, age fields).

## 2026-12-07 — Release fhc-staging-20261207-1449 (Claude Code, Verus)
- Built from `main` `2854728` (PR #27: child usernames, child panel). SHA-256 `adba6e4f654d…6d2327`. Needs `sql/mariadb114_child_usernames.sql` applied FIRST: sign-in reads `fhc_users.username`, so without it every sign-in fails. Tracey applied it, then deployed. Health 200, routing passed, signed-in test passed.
- Quick check that the column exists without signing in: `POST /api/auth/login` with `{"identifier":"<made-up name>","password":"xxxxxxxx"}` returns 401 when present, 500 when missing.

## 2026-12-07 — Staging owns its database (Claude Code, Verus)
- The apex and `staging.familyhub-connect.online` had shared one database. The apex now serves the coming-soon page (`../coming-soon/`), so only staging uses it. Production must get its own database and `config.php` before launch; do not point production at this one, which holds staging test data.

## 2026-12-07 — Release fhc-staging-20261207-1632: no Supabase (Claude Code, Verus)
- Built from `main` `44a5092` (PR #32), SHA-256 `9c92dcaa…d3414fd`. No SQL. `package-release.ps1` now fails if any built file mentions "supabase"; the live JS had 0 mentions. Main script 513 KB → 286 KB.
- Health, Constitution, Timeline, Pet Hub and Locker Room saves now reach the API; Tracey confirmed them signed in. Before this release those pages showed success without saving.

## 2026-12-08 — Team Chat verified (Claude Code, Verus)
- `fhc-staging-20261207-1720.zip` live (no SQL). Team Chat reachable from More and from the Locker Room Chat button; Tracey confirmed it works signed in.

## 2026-12-08 — Family Bank live (Claude Code, Verus)
- Needs `sql/mariadb114_family_bank.sql` (adds `fhc_loan_requests`, `fhc_savings_goals`; adds loan entry types and `loan_id` to `fhc_allowance_ledger`). Tracey applied it, then uploaded `fhc-staging-20261208-0058.zip` (main `259d141`).
- Family Bank reached from More and from the Allowance Wallet at `/finance/bank`. Tracey confirmed loans request, approve and credit the child's balance.

## 2026-12-08 — Accountability live (Claude Code, Verus)
- Needs `sql/mariadb114_accountability.sql` (adds `fhc_accountability_sessions`, `fhc_session_participants`, `fhc_session_accounts`). Tracey applied it, then uploaded `fhc-staging-20261208-0117.zip` (main `0965133`).
- More → Accountability (`/more/court`) runs live sessions; Tracey confirmed open, accounts, reveal and close.

## 2026-12-08 — Creator Studio and private media live (Claude Code, Verus)
- Needs `sql/mariadb114_creator_studio.sql`, a private folder outside `public_html` (0750), and in the config the API reads (`config/fhc-staging.php`, not a `config.php`): `'storage' => ['private_media_root' => '<folder>', 'max_upload_bytes' => 10 * 1024 * 1024]`. PHP `fileinfo` must be on.
- Live: `fhc-staging-20261208-0157.zip` (main `646dacb`, `index-Byn_XJaj.js`). Tracey confirmed Creator Studio works signed in.

## 2026-12-08 — Timeline and Team Chat photos live (Claude Code, Verus)
- Needs `sql/mariadb114_media_attachments.sql` (after `mariadb114_creator_studio.sql`); uses the same private media storage, no config change. Tracey applied it, then uploaded `fhc-staging-20261208-0431.zip` (main `48e2897`). Confirmed working signed in.
- `/api/health` `media` section (PR #41) is the first check if uploads fail.

## 2026-12-08 — Timeline thumbnails live (Claude Code, Verus)
- `fhc-staging-20261208-0448.zip` (main `b2dbc2e`), no SQL. Tracey confirmed Timeline thumbnails and tap-to-enlarge work.

## 2026-12-08 — Password reset by email live (Claude Code, Verus)
- Needs `sql/mariadb114_password_reset.sql`, a cPanel mailbox to send from, and in `config/fhc-staging.php`: `app_origin` and the `smtp` section (host, 465, smtps, mailbox as user/from, password). `/api/health` → `mail.transport: smtp`, `mail.app_origin_set: true`.
- Live: `fhc-staging-20261208-0613.zip` (main `71b6e48`). Tracey confirmed the reset email arrives and the new password works.

## 2026-12-08 — Family Bank loan repayments live (Claude Code, Verus)
- Needs `sql/mariadb114_loan_repayments.sql` (ledger `repayment_of_loan_id`, loan status `repaid`).
- Live: `fhc-staging-20261208-0810.zip` (main `bb11dfd`). Tracey confirmed repayments work.

## 2026-12-08 — Savings goal form live (Claude Code, Verus)
- No SQL. Live: `fhc-staging-20261208-2337.zip` (main `dd53150`). Tracey confirmed setting and changing a goal works.

## 2026-12-09 — Role fix, navigation, Family Announcements live (Claude Code, Verus)
- PR #52 and #53, no SQL: `fhc-staging-20261209-0158.zip` (main `16b6058`). The login role picker is removed; Governance and Transparency work for adults (Tracey's account was corrected from `child` to `adult` in `fhc_users`).
- PR #54 needs `sql/mariadb114_family_announcements.sql` (`fhc_family_announcements`, `fhc_family_announcement_acks`). Live: `fhc-staging-20261209-0226.zip` (main `64a915b`). Tracey confirmed announcements work.

## 2026-12-09 — Family Calendar live (Claude Code, Verus)
- Needs `sql/mariadb114_family_calendar.sql` (`fhc_calendar_events`, `fhc_calendar_event_members`).
- Live: `fhc-staging-20261209-0250.zip` (main `53b3dc0`). Tracey confirmed the calendar works and children can't stop sharing their location.

## 2026-12-09 — Adult-controlled location sharing live (Claude Code, Verus)
- Needs `sql/mariadb114_location_sharing_control.sql` **before** the bundle (every API call reads `fhc_family_members.location_sharing`).
- Live: `fhc-staging-20261209-0321.zip` (main `28064e7`). Adults switch each child's sharing on the Family Map (off by default). Tracey confirmed it works.

## 2026-12-09 — Meal Planner and Shopping List live (Claude Code, Verus)
- Needs `sql/mariadb114_meals_shopping.sql` (`fhc_meal_plan`, `fhc_shopping_items`).
- Live: `fhc-staging-20261209-0407.zip` (main `7736c1b`). Tracey confirmed it works. Meal Ideas stay unconnected until `ai.url` is set in the staging config.

## 2026-12-09 — Meal Ideas AI server live (Claude Code, Verus)
- AWS EC2 `fhc-ai` (`t9g.small`, Ubuntu 26.04 arm64, Elastic IP `77.112.101.38`): Ollama `gemma3:1b` on localhost behind Caddy at `https://ai.familyhub-connect.online` (Bearer token; only `/api/chat`, `/api/tags`).
- Staging config `ai` block set (token kept out of the repo); `/api/health` shows `ai.configured: true`. Tracey confirmed Meal Ideas works.

## 2026-12-09 — Health HQ import/export and health privacy live (Claude Code, Verus)
- No SQL. Live: `fhc-staging-20261209-0802.zip` (main `7fbae29`, PRs #63 and #64). Health HQ exports PDF and CSV and imports CSV (adults); health entries are visible only to the person and their family's adults. Tracey confirmed it works.

## 2026-12-09 — Digital Desk live (Claude Code, Verus)
- Needs `sql/mariadb114_digital_desk.sql` (`fhc_desk_assignments`, `fhc_tutor_profiles`, `fhc_tutor_messages`).
- Live: `fhc-staging-20261209-0819.zip` (main `3d6b215`). AI Tutor uses the existing `ai` config. Tracey confirmed it works.

## 2026-12-09 — Child mode live (Claude Code, Verus)
- Needs `sql/mariadb114_child_mode.sql` **before** the bundle (every signed-in request reads `fhc_sessions.acting_child_id`).
- Live: `fhc-staging-20261209-1002.zip` (main `f51a820`). Adults hand the phone to an under-13 child from Family Members; the adult's password ends it. Tracey confirmed it works.

## 2026-12-09 — Icon fixes, Family Chat, Glossy Toy avatars live (Claude Code, Verus)
- No SQL. Live: `fhc-staging-20261209-1020.zip` (main `d5e38c4`, PRs #70 and #71). Tracey confirmed it works.

## 2026-12-09 — Media revalidation and signed-in skip live; Android candidate proven (Claude Code, Verus)
- No SQL. Live: `fhc-staging-20261209-1108.zip` (main `91bdee9`, PRs #73 and #74). Private media now revalidates on every view (no cached replay on shared devices); opening the site signed in skips the sign-in page. Android candidate (draft PR #75) passed sign-in, private media and isolation on a real phone. Tracey confirmed it works.

### 2026-12-10 — Codex isolated Play catalog correction (local candidate)
- Prepared against server base7e57647519dde566f2b78b75f52db7fc2199114c in G:/AEGIS_COMMERCIAL_APP_REPOS/familyhub-codex-play-server-20261210; shared Verus native/web checkout untouched.
- Launch and Google verification share a strict nested product/base-plan/offer predicate. null means no offer; launch/verify offer comparison is exact null-or-string equality. Flat legacy config maps fail closed and must be migrated before deploying this candidate. Template remains disabled/empty; no live configuration changed.
- Existing family ownership, token cardinality, locking, grants, acknowledgement and RTDN paths retained. Pure predicate cases and bounded client recheck pass; full real MariaDB/API Play-suite evidence is recorded separately before handoff. No commit, push, merge, deploy, phone install or Play activation performed.
2026-12-10 verification completion: actual PHP API + isolated MariaDB11.4 + fake Google Play suite PASS=129 FAIL=0 (exit0), including allowed active trial grants/acknowledgement, exact base/trial mismatch rejection, unlistedoffer rejection, familybinding/cardinality and prior billing/RTDN/rate regression cases. Pure catalog15cases PASS; PHP lint and git diff --check PASS. Initial runs exposed corrected test-fixture quoting and reused rate-limited actor; final immutable run has no fixture warnings. Client scoped recheck native258346a15unitmethods/exact ensureConnected replayPASS; web b39480038tests and installedbridge add/remove/restore/cleanup harnessPASS. No full Gradle/device/realGoogle purchase claim. Test container/server cleanup completed.
2026-12-10 — Tracey explicitly approved committing and pushing the reviewed server correction to feat/play-billing-server for Verus review. Before staging, all8candidate files matched SERVER-MANIFEST.json and patch reverse-apply check passed;129integration+15catalog test evidence unchanged. This approval supersedes the earlier pending commit/push status only. No merge, deployment, configuration activation or Play release is authorized by this approval.

### 2026-12-10 — Stripe module packaging (local)
- api/index.php requires new sibling api/stripe.php, and package-release.ps1 now copies it. Template keeps credentials empty and live activation disabled. Contract v0.3 routes and verification described in ../../STRIPE-BILLING.md.
- PHP lint and MariaDB HTTP suites pass (Stripe 92, Play 129); no release bundle deployed or signed. Stripe sandbox/tax/risk policy remain activation gates.

### 2026-12-10 — v0.4 configuration and transport
- Stripe template now requires Managed Payments and personal-use SaaS category; empty prices/live activation default remain off. REST serializes recursive booleans as true/false; expanded products and refreshed sessions/subscriptions require current Managed Payments proof.
- Apply revised Stripe SQL before module: managed_verified defaults0 for historical rows. PHP source passes lint; Stripe101 integration/config21 checks pass. Read hosting-proof-family/STRIPE-BILLING.md for corrected Managed Payments tax handling and remaining actual hosted/webhook acceptance limits.

### 2026-12-11 — Codex: v0.4.1 positive-payment hardening and real lifecycle progress
- Verus independently verified prior completion e2e and ruled v0.4 zero-trial-paid_until safe/contract-faithful; supplied Tracey-approved v0.4.1 positive amount_paid clarification. Implemented only positive-integer amount_paid filter plus recomputation from current verified invoices (clears old zero-derived proof); realistic fixture amount_paid and required zero-trial/later-positive regressions. No schema/client/native changes.
- Red104PASS1expectedFAIL; greenStripe105PASS0FAIL/Play129PASS0FAIL/config21PASS. PHP lint, host bash syntax, reversepatchcheck, whitespacePASS. Test containers cleaned up. Delta patchFAEA9F618A6231989E089AF207C26476EC9FEFFF2C8AB73AE2BF7AB1B094F04B; manifest1EA9F2503A9A536D2AE48EFE4593E774DEC933AC16FA8FF9E3D3109625D03DBD. Under projectless Codex outputs, sent Verus re-reviewAC6C938230B10E7F8E6F46A8152015AAF55849A8F61C0986A0774485D7029D1C.
- Real preclock refresh trial paid_untilNULL/trialgrantunchanged, yearlyboundunchanged. Existing monthly customer clock_1UlgjvLLKFLplB2ZkZXl2lXe attached via supported current API. Real trial conversion positiveinvoiceACTIVE until2027-01-19T02:02:40Z; real monthly renewalACTIVE until2027-02-19T02:02:40Z. Stripeclock advances provider time only; appwallclock unchanged, no full realwall expiry claim.
- Exact fresh real signed delivery replay200duplicate, bodyhash/attempt1 unchanged; temporary raw/signature capture removed and receiverrouter restored. Separate older CLI sameeventid renderedchangedbody409event_conflict retained original row; watch separate, no source fix bundled.
- Tracey explicitly approved portal bearer-link disclosure; new URLs sent VerusA3215BBA19B5DBB0D9C67F6B843194DC8B34A77D43B29D969D7BEEAF1F81F56B. Managed Payments rejected API default_payment_method update; decline test method attached but unused, original default unchanged, next failureclock NOTadvanced. Requested monthly declinecard update through portal before failure/recovery and later cancellation. Browser update/cancellation, failure/recovery and independent v0.4.1 review pending. Four unboundaccount retry events remain separate.
- Lifecycle progress manifestCD084D6E8DC2B369A1D286147DB5CAF326E8955CF57FA9CD6EDE164011A2C134. Listener64904/receiver78928 running; no commit/push/deploy/live/accounttax/program changes.
