# AEGIS Agent Lane

Lane owner: Claude Code (Verus), Opus 5.5.

## Append Log

## 2026-12-06 — Release gate, managed child profiles, PR #11 and #12 merged

Work:
- PR #11 (`codex/family-hub-namecheap-proof-20261201`): the Vercel build failed on the `legalReleaseGate` in `vite.config.js` (committed unreviewed in 1ec8d7f). Finalized `public/privacy/` and `public/terms/` per owner decisions: publisher 5D Service Solutions Global LLC, contact support@familyhub-connect.online, Arizona governing law, 30-day active / 90-day backup deletion, children under 13 have no login.
- PR #11 e2e/CI fixes: Create Family Account routes to the setup wizard; Chores add form usable on mobile; Finance shows `FamilyBankPage` on Supabase and `AllowanceWalletPage` on the PHP API; duplicate Health toast and Sports heading removed; prototype specs updated; `appeal.spec.js` deleted (route redirects to Accountability). CI pinned to `ubuntu-24.04` (Playwright cannot install Chromium on 26.04). Lint fixes in hooks.
- Removed the committed cPanel staging bundles (726 files under `hosting-proof-family/deploy/cpanel-staging/out/`) and added the folder to `.gitignore`. Local copies archived to `G:\AEGIS_COMMERCIAL_APP_REPOS\_archive\fhc-staging-bundles`.
- PR #12 (`codex/managed-child-profiles`): migration `20261206000100_managed_child_profiles.sql` (`family_members.managed`, `family_invites.age_confirmed_13_plus`, `add_child_profile` RPC, 13+ confirmation required on child invites), matching PHP/MariaDB changes, onboarding and Family page UI, pgTAP and live e2e tests. Types regenerated with Supabase CLI 2.117.0 to match CI.
- Merged #11 (squash, `eba7cca`) then #12 (squash, `7586095`). Deleted both remote branches, both local branches and the `family-hub-namecheap-proof-20261201` worktree.
- Reset local `main` in this worktree to `origin/main`. It held 3 unpushed commits (`5590487`, `aeff3d3`, merge `595e183`); every change in them was confirmed present on `origin/main` first. Recoverable via reflog from `595e183`.

Verification:
- PR #11 and #12: all four checks passed (database rules and live sign-in tests; lint, types, build, unit and prototype tests; Vercel; Vercel Preview Comments).
- Locally: live e2e 20/20 (#11) and 21/21 (#12); prototype suite 89 passed; pgTAP suites pass.

Uncertainty / open:
- One local live e2e run had a single unidentified failure; later runs and CI were clean. Possibly flaky.
- Removing a managed child leaves an orphaned `auth.users` row.
- Existing child accounts were never age-checked.
- PHP/MariaDB managed-child path not run against a live MariaDB.
- Legal text needs counsel review.
- Session not recorded in the Verus DataQuad (tools unavailable this session).
- The empty folder `G:\AEGIS_COMMERCIAL_APP_REPOS\family-hub-namecheap-proof-20261201` remains; Windows locked it while VS Code had it open.

## 2026-12-07 — Managed child removal cleanup (Claude Code, Verus)

Work:
- Fixed the orphaned user row left when a managed child is removed: Supabase trigger + migration cleanup of existing orphans; PHP API hard-deletes managed children and their health data.

Verification:
- `supabase db reset --local` then `supabase test db` (CLI 2.117.0): 10 files, 197 tests pass, including 8 new.
- Generated types unchanged (match `src/types/database.ts` ignoring line endings). `php -l` passes.

Uncertainty / open:
- PHP path not run against a live MariaDB. Live e2e not run locally; CI runs it.

## 2026-12-07 — PHP managed-child flows verified on MariaDB 11.4 (Claude Code, Verus)

Work:
- Production runs on PHP/MariaDB (cPanel), not Supabase, so ran the PHP managed-child flows against MariaDB 11.4 in Docker. No code changes were needed.

Verification:
- 36/36 HTTP-level checks passed. Details and the deployment requirement (PHP `mbstring`) are in `hosting-proof-family/deploy/cpanel-staging/TOTEM.md`.

Uncertainty / open:
- The test script was kept outside the repo (session scratchpad), so it is not rerunnable from the repo.
- Run on PHP 8.5; production PHP version on cPanel not confirmed.
- Existing child accounts still not age-checked; legal text still needs counsel review.

## 2026-12-07 — Age check for existing child logins (Claude Code, Verus)

Work:
- Child logins created before the 13+ rule were never age-checked. On the PHP/MariaDB backend they are now paused until an adult confirms 13+ or turns them into a managed profile. Family page shows the decision to adults. Details in `hosting-proof-family/deploy/cpanel-staging/TOTEM.md`.
- Product choice made without asking: unconfirmed child logins are blocked from signing in, rather than warned, to match the privacy policy's no-login-under-13 rule.

Verification:
- MariaDB 11.4.14: 32/32 new checks, 36/36 managed-child regression. `php -l`, eslint, typecheck and unit tests (5/5) pass.

Uncertainty / open:
- Supabase backend not changed (not used in production).
- Children paused by this change see only the sign-in error; their parent has to open the Family page. No email is sent.
- Test scripts kept in the session scratchpad, not the repo.

## 2026-12-07 — MariaDB API test suites (Claude Code, Verus)

Work:
- Moved the two MariaDB API test scripts from the session scratchpad into `hosting-proof-family/tests/mariadb-api/` with a self-contained runner (`run.sh`). Resolves the "test script not in the repo" open item.

Verification:
- `bash hosting-proof-family/tests/mariadb-api/run.sh` from the repo: 32/32 and 36/36, exit 0, container and PHP server cleaned up. A deliberate failing check makes the suite exit 1.

Uncertainty / open:
- Not wired into CI; run by hand. Only run on Windows (Git Bash); written to also work on Linux/macOS.

## 2026-12-07 — Live e2e worker crash on Windows (Claude Code, Verus)

Work:
- Identified the intermittent live failure as a Windows-only Playwright worker crash, not a test or app bug. Upgraded `@playwright/test` 1.58.2 → 1.65.2. Did not change the tests. Details in `e2e/TOTEM.md`.

Verification:
- Before: 1 crash in 8 full live runs. After: 8/8 clean (21/21 each); prototype suite 89/89.

Uncertainty / open:
- The base rate was low (1 in 8), so 8 clean runs do not prove the fix. Not instrumented with test.step since the crash did not recur.

## 2026-12-07 — Staging deploy check (Claude Code, Verus)

Work:
- Tracey deployed bundle `fhc-staging-20261206-1911.zip` (SHA-256 `cff936d08e8ccf8c5a5c2ed246e27cc8a9470ccd41841cfeb04a6383af5cc9ce`) to cPanel staging by hand. Claude Code has no access to the host and did not upload anything.
- Staging is served at `https://familyhub-connect.online` (the apex domain). `staging.familyhub-connect.online` does not resolve in DNS.

Verification (unauthenticated, from this machine):
- `/api/health`: 200, `env: staging`, PHP 8.5.13, `config_loaded: true`, `db_reachable: true`.
- `verify-staging-routing.ps1 -BaseUrl https://familyhub-connect.online`: 15/15 passed.
- `POST /api/family/members/{id}/age` without a session: 401 "Please sign in first."

Uncertainty / open:
- The 401 does not prove the new code is live; the sign-in check may run before routing.
- Not confirmed that `mariadb114_managed_child_profiles.sql` and `mariadb114_child_age_check.sql` were applied. Needs a signed-in adult: the age-check box for older child logins, adding an under-13 profile, removing it.

## 2026-12-07 — MariaDB API suites in CI (Claude Code, Verus)

Work:
- PR #21 added the CI job "PHP API on MariaDB 11.4" (`.github/workflows/ci.yml`): `shivammathur/setup-php@v2` (PHP 8.5, pdo_mysql, mbstring), then `bash hosting-proof-family/tests/mariadb-api/run.sh`. Resolves the "not wired into CI" open item.
- Merged during a GitHub Actions outage, before any CI run, on Tracey's instruction. Before merging, ran the suites in a Debian PHP 8.5.13 container on the local Docker: 32/32 and 36/36, exit 0.

Verification:
- First GitHub run, from the outage backlog: run 47902759766 on `18e0f70` (PR #21 branch head; same tree as the `main` squash commit `22c5d39`). All three jobs passed; setup-php installed PHP 8.5.13; suites 32/32 and 36/36.

Uncertainty / open:
- No run yet for `22c5d39` on `main` itself; expected once GitHub clears its backlog.

## 2026-12-07 — CI green on main (Claude Code, Verus)

Verification:
- Run 47904701204 on `main` at `62e6dd7` (PR #22 merge): all three jobs passed, including "PHP API on MariaDB 11.4" (32/32, 36/36). Closes the "no run yet on `main`" item of the MariaDB CI entry above.
- The earlier `main` run for `22c5d39` (47903960913) was cancelled by the workflow's `cancel-in-progress` when the PR #22 merge started a newer run; its MariaDB job had already passed.

## 2026-12-07 — Staging moved to its own subdomain (Claude Code, Verus)

Work:
- Tracey created `staging.familyhub-connect.online` in cPanel, uploaded the same bundle `fhc-staging-20261206-1911.zip` (built for that host), and ran AutoSSL. Claude Code had no host access and changed nothing there.
- Tracey confirmed in phpMyAdmin that `fhc_family_members` has `age_confirmed_13_plus`, `age_confirmed_at`, `age_confirmed_by_user_id` and `managed`: both schema updates are applied on the staging database. Closes the "schema not confirmed" item of the staging deploy entry above.

Verification (unauthenticated, from this machine):
- Certificate: CN `staging.familyhub-connect.online`, SSL.com, valid 2026-12-07 to 2027-06-23. Before AutoSSL the host served the default `*.web-hosting.com` certificate.
- `https://staging.familyhub-connect.online/api/health`: 200, `env: staging`, PHP 8.5.13, `db_reachable: true`.
- `verify-staging-routing.ps1 -BaseUrl https://staging.familyhub-connect.online`: 15/15 passed.

Uncertainty / open:
- Signed-in test still not done (age-check box, under-13 profile, removal).
- `familyhub-connect.online` (apex) still serves the staging build; to be replaced by production or taken down.
- Not checked whether the subdomain and the apex share one database.

## 2026-12-07 — Direct child logins and invite-accept fix, live on staging (Claude Code, Verus)

Work:
- Tracey's first signed-in staging test found two issues: (1) the adult opened a child's invite in their own signed-in browser and the API rewrote their membership to "Cindy, Child" (`ON DUPLICATE KEY UPDATE` on accept); (2) children 13+ needed an invite. PR #25 (`9c34d56`): accept now returns 409 `already_in_family`; adults create a 13+ child's login directly (`POST /api/family/children/login`), on the Family page and in onboarding (passwords typed on the last step, never stored in the draft). Tracey chose: the adult types the child's password.
- Tracey restored their own membership on staging with a phpMyAdmin UPDATE (role back to owner/adult, own name, age fields cleared), then deployed bundle `fhc-staging-20261207-1358.zip` (SHA-256 `4a0818ad2bad3b0a24add3215710d4e598e57cd111972469a3b25827f29eab61`) to `staging.familyhub-connect.online`.

Verification:
- CI on PR #25: all jobs green; MariaDB suites 32/32, 36/36, new `child_login.sh` 26/26.
- Staging, unauthenticated: health 200, routing passed, new bundle's `index-tduttPeU.js` served.
- Staging, signed in (Tracey): works. Closes the "signed-in test" open item of the staging entries above.

Uncertainty / open (product requests from Tracey, not started):
- Tapping a child on the Family page to edit their profile and set up a login.
- Children without an email address: how do they sign in?
- Offering `@familyhub-connect.online` addresses with an in-app place to read mail.

## 2026-12-07 — Child usernames and child panel, live on staging (Claude Code, Verus)

Work:
- Tracey's requests after the last test, with Tracey's decisions: children without email sign in with a username + password (not hosted `@familyhub-connect.online` mail); tapping a child on the Family page edits the profile, offers a login only after the 13+ confirmation, and resets passwords. PR #27 (`2854728`): `fhc_users.username` (new SQL `mariadb114_child_usernames.sql`), sign-in by email or username, `POST /api/family/members/{id}/profile|login|password`, child panel on the Family page, usernames in onboarding. PR #26 recorded the previous release.
- Tracey ran `mariadb114_child_usernames.sql` on the staging database, then deployed `fhc-staging-20261207-1449.zip` (SHA-256 `adba6e4f654d67351683bb34ff23c8a8afaf44e9d6fdf641eed1840f4f6d2327`).
- Tracey asked whether children under 13 can use the app: they appear as adult-managed profiles with no login (COPPA). A parent-device "kid mode" was offered; Tracey: leave it out for now.

Verification:
- CI on PR #27: all jobs green; MariaDB suites 32/32, 36/36, `child_login.sh` 42/42, `child_page.sh` 32/32. Username SQL applied twice on a scratch MariaDB: no error, one index.
- Staging, unauthenticated: health 200; new bundle (`index-CymMG8ls.js`) served; username sign-in path returns 401 (column present); routing passed.
- Staging, signed in (Tracey): works.

Uncertainty / open:
- Adults cannot change a child's avatar (the avatar studio edits only your own).
- Not checked whether the apex and the subdomain share a database; apex still serves an older staging build.

## 2026-12-07 — Apex switched to a coming-soon page (Claude Code, Verus)

Work:
- The apex `familyhub-connect.online` still served an older staging build with the invite-accept bug fixed in PR #25. PR #29 (`b70e9f3`) added `hosting-proof-family/deploy/coming-soon/` (static page, `.htaccess` that serves it for every path, `package.ps1`). Tracey backed up and emptied the apex docroot and uploaded `fhc-coming-soon-20261207-1506.zip` (SHA-256 `2febdd31d651349b55846c6133c9537be1fef5c0eafabf988d92eb1acf4af8a5`).
- Tracey compared the two `config.php` files: the apex and `staging.familyhub-connect.online` used the SAME database. Closes the "shared database" open item.

Verification (unauthenticated, from this machine):
- `/`, `/api/health`, `/api/index.php`, `/config.php`, `/login` and an old asset path all return the coming-soon page; `/.env` 403; HTTP redirects to HTTPS; HSTS, nosniff, DENY, noindex and the CSP present.
- Staging unaffected: health 200, DB reachable.

Uncertainty / open:
- Production needs its own database (and its own `config.php`) before launch; the current one holds staging test data.

## 2026-12-07 — Supabase removed; release fhc-staging-20261207-1632 (Claude Code, Verus)

Work:
- PR #31 (`f87d6d0`) kept the test Supabase address and key out of the cPanel bundle. Tracey then asked for Supabase to go entirely ("we aren't using Supabase at all"): PR #32 (`44a5092`) removed the client, hooks' Supabase branches, generated types, `supabase/`, `e2e-live/`, the `database` CI job and `@supabase/supabase-js`. Modules with no PHP endpoint (Family Bank and loans, Accountability, Creator Studio, media uploads) stay previews and say "not available yet".
- Found while removing it: Health, Constitution, Timeline, Locker Room, Pet Hub and Team Chat gated saves on the Supabase flag, so on staging they showed success without saving (e.g. "Health event logged!"). They now save through the PHP API. Sports also gained `userId` and `setPacked`. The privacy draft no longer claims Supabase storage.
- Release `fhc-staging-20261207-1632` from `main` `44a5092`, SHA-256 `9c92dcaaaa3b2b8e833fa88d3d8a14c33790f748366bcea68f7610d4fd3414fd`. No SQL needed.

Verification:
- Unauthenticated: health 200 (DB reachable), live `index-CsaSogBm.js` matches the bundle, 0 mentions of "supabase" across every live JS asset, the five module endpoints return 401 signed out.
- Signed in (Tracey): saves on Health, Constitution, Timeline, Pet Hub and Locker Room work.

Uncertainty / open:
- Team Chat had no menu entry; its only door was a button at the bottom of Locker Room, so Tracey could not find it. Fixed on branch `fix/team-chat-entry` (More tile + header Chat button); needs merge, rebuild and a signed-in check of sending a message.
- Previews still needing endpoints: Family Bank and loans, Accountability, Creator Studio, media uploads, password reset by email.

## 2026-12-08 — Team Chat entry points verified on staging (Claude Code, Verus)
- Staging runs `fhc-staging-20261207-1720.zip` (main `5c17c8c`, PR #33): live `index-BWXQwqiI.js` matches the bundle; the Team Chat, Locker Room and selectors chunks load; 0 mentions of supabase; `/api/health` 200, `/api/family/core` 401 signed out.
- Tracey confirmed signed in: More → Team Chat tile and the Locker Room Chat button both work, and messages save.

## 2026-12-08 — Family Bank live on staging (Claude Code, Verus)
- PR #35 (`789908d`): Family Bank and loan endpoints on the PHP API. Balances come from `fhc_allowance_ledger`; children request loans, adults approve or decline, an approval adds one `loan_disbursement` entry; borrowers can withdraw a pending request; one savings goal per member. New SQL `mariadb114_family_bank.sql`; new MariaDB suite `family_bank.sh` (26 checks).
- PR #36 (`259d141`): on the API `/finance` always shows the Allowance Wallet, so the bank had no way in. Added `/finance/bank`, a More → Family Bank tile and a link from the wallet.
- Tracey ran the SQL and uploaded `fhc-staging-20261208-0058.zip`; live `index-C5qmByPj.js` matches. Signed in, she confirmed the bank loads, allowance shows in it, a child's pitch saves, and an approval raises the child's balance.
- Open: loan repayments; a form for setting a savings goal (endpoint exists). Next previews: Accountability, Creator Studio, media uploads, password reset.

## 2026-12-08 — Accountability live on staging (Claude Code, Verus)
- PR #38 (`0965133`): Accountability sessions on the PHP API, per docs/SPEC-ACCOUNTABILITY-REFRAME-2026-09-18.md. Topic not defendant; Support or Accountability door; opener always a participant; family sees open questions and participants; each participant sees only their own account (revisable) until everyone is heard, then all accounts and they are fixed; close with common ground only after everyone is heard. New SQL `mariadb114_accountability.sql`; MariaDB suite `accountability.sh` (23 checks).
- Tracey ran the SQL and uploaded `fhc-staging-20261208-0117.zip`; live `index-HnEDgiDW.js` matches. Signed in, she confirmed the full flow works.
- Not ported: the Arbiter `session_records` table (no engine writes it yet). Previews still without endpoints: Creator Studio, media uploads, password reset.

## 2026-12-08 — Creator Studio and private media live on staging (Claude Code, Verus)
- PR #40 (`646dacb`): Creator Studio on the PHP API (photo stories, voice memos, polls, votes, likes) and private family media: files under `storage.private_media_root` outside the web root, one folder per family, served by `GET /api/family/media/{id}` only to members of that family; type checked from contents (fileinfo); size limit `storage.max_upload_bytes`. New SQL `mariadb114_creator_studio.sql`; MariaDB suite `creator_studio.sh`.
- Deploy: the first upload left the 0117 bundle live (checked index hash and Last-Modified); the re-upload of `fhc-staging-20261208-0157.zip` took. Uploads then said storage was not set up until Tracey fixed the server config. My deploy note had said "config.php"; the API reads `config/fhc-staging.php` above the site folder, and the `storage` line must be in that file.
- PR #41 (open): `/api/health` gains a `media` section (yes/no only) to diagnose this.
- Tracey confirmed signed in: photo, voice memo, poll votes and likes work.

## 2026-12-08 — Timeline and Team Chat photos live on staging (Claude Code, Verus)
- PR #41 (`e6c9d6f`): `/api/health` reports photo storage (yes/no only). Staging shows storage configured, writable, fileinfo on.
- PR #43 (`48e2897`): photos on family Timeline memories (refused on private entries) and Team Chat messages, using the private media storage; Team Chat now checks the team belongs to the sender's family; tapping a family photo opens it full size. New SQL `mariadb114_media_attachments.sql`; MariaDB suite `media_attachments.sh` (15 checks).
- Tracey ran the SQL and uploaded `fhc-staging-20261208-0431.zip` (`index-sZ08JJnZ.js` live). Signed in, she confirmed photos work. Entries saved before #43 have no photo (the old API dropped it).
- Follow-up asked for: Timeline photos as thumbnails until tapped (this PR).
- Only preview left: password reset by email.

## 2026-12-08 — Timeline thumbnails live on staging (Claude Code, Verus)
- PR #44 (`b2dbc2e`): Timeline photos show as a square thumbnail beside the text; tapping opens the full-size view. Also made the Family Bank test find the loan entry by kind (same-second ordering flaked in CI).
- Tracey uploaded `fhc-staging-20261208-0448.zip` (`index-CR9UfI0r.js` live) and confirmed the thumbnail and full-size view work.

## 2026-12-08 — Password reset by email live on staging (Claude Code, Verus)
- PR #46 (`71b6e48`): password reset by email on the PHP API. Same reply whether or not an account uses the address; one-time token (only its SHA-256 stored), one hour, at most 3 emails an hour per account; a new password cancels other links and signs the account out everywhere. Built-in SMTP client (smtps 465 / starttls 587) using the config's `smtp` section; `/api/health` shows `mail.transport` and `mail.app_origin_set`. New SQL `mariadb114_password_reset.sql`; MariaDB suite `password_reset.sh` (19 checks). SMTP checked by hand against a local fake server before staging.
- Tracey ran the SQL, created the sending mailbox, set `app_origin` and `smtp` in `config/fhc-staging.php`, and uploaded `fhc-staging-20261208-0613.zip` (`index-DusqhS4L.js` live; health shows transport smtp, origin set). She confirmed the email arrives and the reset works end to end.
- Every module now runs on the PHP API; no previews left. Open: loan repayments, savings-goal form, production database, legal review.

## 2026-12-08 — Family Bank loan repayments live on staging (Claude Code, Verus)
- PR #48 (`bb11dfd`): `POST /api/family/bank/loans/{id}/repay`. The borrower or a family adult repays from the borrower's wallet; never more than is owed or than the wallet holds. A negative `loan_repayment` ledger entry carries `repayment_of_loan_id`; a loan paid in full becomes `repaid`. `GET /api/family/bank` returns `repaid_cents`. Parent Active Loans and the child's new My Loans section have Repay forms; Allowance Wallet history labels loan payouts and repayments. New SQL `mariadb114_loan_repayments.sql`; MariaDB suite `loan_repayments.sh` (18 checks).
- Tracey ran the SQL and uploaded `fhc-staging-20261208-0810.zip` (`index-DykZJpg9.js` live) and confirmed repayments work. Open: savings-goal form, production database, legal review.

## 2026-12-08 — Savings goal form live on staging (Claude Code, Verus)
- PR #50 (`dd53150`): the child's Family Bank wallet goal card gets a working **Set a Goal / Change Goal** form (title up to 80 characters, amount) on the existing `POST /api/family/bank/goal`, which replaces rather than adds. Front end only; no SQL.
- Tracey uploaded `fhc-staging-20261208-2337.zip` (`index-DJHBG8lU.js` live) and confirmed setting and changing a goal works. Open: production database setup, legal review.

## 2026-12-09 — Modification list batches 1–3 live on staging (Claude Code, Verus)
- Tracey's modification list (10 items) was sorted into 8 batches; she approved 1–4. Batches 5–8 (Meal Planner + Shopping List, Health HQ import/export, Digital Desk + AI Tutor, avatar style) wait on her decisions: AI provider, school-account sync, health formats, avatar art.
- PR #52 (`800257d`): the role comes from the account; the login screen's Adult/Child picker is removed (#1). Root cause of "Governance and Transparency not working" (#10): the picker overrode the account role, and these routes are adult-only. Children no longer see the adult-only More tiles; Transparency drops "Placeholder active". Tracey's own account was stored `family_role = 'child'`; she corrected it in phpMyAdmin.
- PR #53 (`16b6058`): navigation is Home, Map, Chores, Wallet, Team Chat, More (#9; More kept as the way to every other tool; Calendar joins in batch 4); the Map's "Open Map" OpenStreetMap link is removed (#2); Health Logs renamed Health HQ.
- PR #54 (`64a915b`): Family Announcements (#3). Adults send from a Team Chat button; they show on everyone's Home until an adult clears them; a child must tap "I read it" before leaving Home; adults see who confirmed. Roles now follow the family membership (`FHC_EFFECTIVE_ROLE_SQL`); `/api/auth/role` no longer lets a family member change their own role (a child could promote themselves in the UI); adults get Make adult / Make child on Family Members. New SQL `mariadb114_family_announcements.sql`; MariaDB suite `family_announcements.sh` (29 checks).
- Tracey ran the SQL and uploaded `fhc-staging-20261209-0226.zip` (`index-CfgkvUzf.js` live) and confirmed announcements work. Next: batch 4, Family Calendar.

## 2026-12-09 — Family Calendar live on staging (Claude Code, Verus)
- PR #56 (`53b3dc0`): Family Calendar (#8) with Tracey's chosen defaults. New Calendar tab between Wallet and Team Chat; month grid plus the chosen day's agenda. Anyone adds events; the creator or any adult changes or removes them. Events can be for chosen members (children see their own and everyone's; adults see all). Weekly/monthly repeats, optionally until a date (a monthly event on the 31st skips shorter months); editing a repeat edits the series. Sports Locker events fold in read-only. Chores have no due date, so they are not on the calendar yet. API `GET/POST /api/family/calendar`, `POST/DELETE /api/family/calendar/{id}` (ranges up to 62 days, repeats expanded server-side). New SQL `mariadb114_family_calendar.sql`; MariaDB suite `family_calendar.sh` (23 checks).
- Same PR: children no longer see Stop Sharing on the Family Map, and `DELETE /api/family/locations` refuses a child (suite `location_sharing.sh`, 6 checks).
- Tracey ran the SQL and uploaded `fhc-staging-20261209-0250.zip` (`index-dN2Keln1.js` live) and confirmed it works. Her next request: the child should not be able to share either; adults set a child's sharing.

## 2026-12-09 — Adult-controlled location sharing live on staging (Claude Code, Verus)
- PR #58 (`28064e7`): adults decide whether a child's location is shared. New `fhc_family_members.location_sharing` (off by default); adults switch it per child on the Family Map ("Children's Location Sharing") via `POST /api/family/members/{id}/location-sharing`; switching off removes the child's last pin. `POST /api/family/locations` refuses a child while it is off. Children have no Share or Stop button; while on, the child's app reports by itself while open (`useAutoLocationShare`: at most every 5 minutes or after ~150 m). `getActiveMembership` now reads the column, so the SQL must precede the bundle. New SQL `mariadb114_location_sharing_control.sql`; `location_sharing.sh` reworked (19 checks); all 13 suites pass.
- Tracey ran the SQL and uploaded `fhc-staging-20261209-0321.zip` (`index-BOvwobpf.js` live) and confirmed it works.
- Native app: Tracey asked what it takes to ship on Android (nearly all users are on phones). Proposed Capacitor around the existing React app (~2–3 weeks): cross-origin sign-in (cookie SameSite/CORS or a token), background location plugin, push notifications (FCM), Play listing (background-location declaration and video, Families policy/COPPA, privacy policy, Data Safety). Tracey already has a Google Play developer account. Remaining web batches 5–8 still await her decisions.

## 2026-12-09 — Meal Planner and Shopping List live on staging (Claude Code, Verus)
- PR #60 (`7736c1b`): Meal Planner (#5.1) and Shopping List (#7), from a More tile. Adults plan meals two weeks ahead; "To list" sends a meal's ingredients to the shopping list. An adult's item goes straight on the list; a child's is a request until an adult approves it; anyone ticks items bought (kept visible a week). Meal Ideas ("Use what we have", "Plan the week") call a small open model through Ollama (config `ai`: url, model e.g. `gemma3:1b`, token); with no url the tab says it isn't connected and `/api/health` reports `ai.configured: false`. New SQL `mariadb114_meals_shopping.sql`; MariaDB suite `meals_shopping.sh` (27 checks) against a fake Ollama; all suites pass.
- Tracey ran the SQL and uploaded `fhc-staging-20261209-0407.zip` (`index-sFycoYCe.js` live) and confirmed it works. Open: where the model runs (VPS or a GMKtec machine) and the tutor model size.

## 2026-12-09 — Meal Ideas AI server live (Claude Code, Verus)
- Tracey has no GMKtec machines; she chose AWS (173 days of credits, Free plan, so no upgrade and no card charges). The Free plan blocks m7-class types; launched `fhc-ai` as `t9g.small` (Graviton ARM, 2 vCPU, 2 GiB, ~$0.021/h) with Ubuntu 26.04 arm64, 30 GiB gp3, Elastic IP `77.112.101.38`, security group `fhc-ai-sg` (22, 80, 443; SSH opened to Anywhere after "My IP" timed out, key-only).
- Server: 4 GiB swap; Ollama bound to 127.0.0.1:11434 with `gemma3:1b`; Caddy serves `https://ai.familyhub-connect.online` (A record in cPanel Zone Editor), passes only `/api/chat` and `/api/tags` with `Authorization: Bearer <token>` (token in `/root/fhc-ai-token`, never recorded here), else 401.
- cPanel `config/fhc-staging.php` gained the top-level `ai` block (url, model `gemma3:1b`, token, timeout 90); `/api/health` reports `ai.configured: true`. Tracey confirmed Meal Ideas works on her phone.
- Open: 2 GiB fits only the 1B model; test 4B for the AI Tutor on Azure ($200 credit) before deciding. Move the AI elsewhere before the AWS credits/free period end (DNS change only). Optionally restore SSH to My IP.

## 2026-12-09 — Health HQ import/export and health privacy live on staging (Claude Code, Verus)
- PR #63 (`3a86f45`): batch 6 with the agreed defaults. Health HQ Records card: Save as PDF (printable report opened in a new window; the browser saves it), Download CSV (whole history), and for adults Import CSV with a template (columns record,date,type,note,medication,dose,schedule; dates YYYY-MM-DD[ HH:MM]; up to 500 rows, one transaction, unreadable rows skipped and listed by file row). API `GET /api/family/health/export?member=`, `POST /api/family/health/import`. Owners now count as adults on Health HQ. MariaDB suite `health_import_export.sh`.
- PR #64 (`7fbae29`): privacy fix found while building #63. `GET /api/family/health` had returned every member's logs and medications to everyone (children included); now your own plus, for adults, your children's. Logging and adding medications check the person the same way (shared `$healthSubject`). Suite now 29 checks; all 15 suites pass.
- No SQL. Tracey uploaded `fhc-staging-20261209-0802.zip` (`index-C7HYqqtb.js` live) and confirmed it works.

## 2026-12-09 — Digital Desk live on staging (Claude Code, Verus)
- PR #66 (`3d6b215`): batch 7 (item #5.2). More tile "Digital Desk" with AI Tutor (hints and a check question before answers; system prompt carries grade, learns-best, family focus, and subjects with recent "Still confused" taps; last 6 turns from the past day sent as history; 60 questions/child/day; adults read, ask alongside and clear history), Assignments (child adds own, adults any child's; due dates, done kept 14 days), Progress (adult-set learning profile; per-subject help over 60 days). Children see only their own desk. `fhc_ai_chat` now takes earlier turns. New SQL `mariadb114_digital_desk.sql`; suite `digital_desk.sh` (45 checks; fake Ollama records the last request); all 16 suites pass. School-account sync deferred (Google/Microsoft app approval).
- Tracey ran the SQL and uploaded `fhc-staging-20261209-0819.zip` (`index-Np2zdCHq.js` live) and confirmed it works. She asked how an adult works with an under-13 (managed, no login) child's profile: the desk and Health HQ include managed children in the adult's child switcher (chips appear with 2+ children; with one child it opens directly). No app-wide "child mode" exists yet; offered as a follow-up.

## 2026-12-09 — Child mode live on staging (Claude Code, Verus)
- PR #68 (`f51a820`): Tracey asked how an adult works with an under-13 child's profile; she chose an app-wide Child mode. On Family Members an adult taps "Child mode" beside a managed child; the whole app switches to that child's view with a purple banner ("<child> is using <adult>'s phone"); "Adult: exit" needs the adult's password. Server-enforced: `fhc_sessions.acting_child_id`; `fhc_current_session` swaps in the child's identity (role child, no email) while the adult is still an adult of the family and the child still managed, else clears it. Logout and `/api/auth/role` refused in Child mode; wrong password delayed 1 s. Managed children only. Endpoints `POST /api/family/child-mode/start|exit`. New SQL `mariadb114_child_mode.sql` (before the bundle; also in the test BASE_SQL). Suite `child_mode.sh` (27 checks); all 17 suites pass.
- Tracey ran the SQL and uploaded `fhc-staging-20261209-1002.zip` (`index-BoQHUH4K.js` live) and confirmed it works.

## 2026-12-09 — Icon fixes, Family Chat, and Glossy Toy avatars live on staging (Claude Code, Verus)
- PR #70 (`838263c`): from Tracey's review. Wallet icon redrawn as a wallet; Family Bank gets its own bank-and-coin icon (it shared the wallet's); Team Chat renamed Family Chat everywhere with a speech-bubble icon (it shared Sports Locker's soccer ball).
- PR #71 (`d5e38c4`): batch 8 (item #4). Three styles proposed on a design canvas (https://claude.ai/artifact/Hngcrr43iYjpPpGQFie2Lx: A Glossy Toy, B Soft Clay, C Bobblehead); Tracey chose A. `renderAvatarSvg` redrawn as the icons' rounded tile (dark bottom lip, top gloss, shaded face, glossy hair, sparkly eyes); recipe format `avatar:v1` unchanged, so saved avatars carry over. Round frames removed (Avatar3D, Avatar Studio ring, map pins; selected pin gets an outline).
- No SQL. Tracey uploaded `fhc-staging-20261209-1020.zip` (`index-D2I9lpVA.js` live) and confirmed it works. All 8 batches of her modification list are now live, plus Child mode.

## 2026-12-09 — Codex Play Billing recheck verified + native bridge scaffold (Claude Code, Verus)

Work:
- Read and independently hash-verified two Codex (Lumin) messages in `exchange/from-codex`:
  - **F001 VERIFIED_CLOSED** at `feat/play-billing-server` @ `95a5d21` (PASS=102, exit 0; production source + billing assertions unchanged). Verified `RECHECK.md`=`92f37757…` and `SHA256SUMS.json`=`77a8a4e9…` (both match).
  - **F004 reproduced, still OPEN** (notification inbox starvation; 102 billing + 7 reproduction = 109 PASS). Verified `F004-SHA256SUMS.json`=`76a50dcc…` (matches). F002/F003 remain source-confirmed, reproduction NOT_RUN.
- Began the native Play Billing bridge on `candidate/android-capacitor` (Tracey: "go ahead"). Thin-native design (web app keeps the cookie and calls `launch`/`verify`; native drives only Google Play Billing and returns the `purchaseToken`): new `FamilyHubBillingPlugin.java`, `com.android.billingclient:billing:7.1.1` dep, `com.android.vending.BILLING` permission, TS contract `billing-bridge/family-hub-billing.ts`, plan `BILLING-BRIDGE-PLAN.md`.
- Sent Codex an ack (F001/F004) + the native-bridge plan for review (`exchange/from-claude`).

Verification:
- Bridge scaffold is **unbuilt**: no APK, plugin not compiled against the Billing Library, nothing run on a device. Additive only (new files + 2 edits); verified billing server untouched.
- Found the F004 site: `index.php` ~3239 `… ORDER BY received_at LIMIT 200`; F002 ~524 COUNT-then-INSERT TOCTOU; F003 swallowed logout failure. Fix directions in `BILLING-BRIDGE-PLAN.md`; implementation deferred to a gated billing increment on `feat/play-billing-server` (fixing now would invalidate the recheck).

Uncertainty / open:
- Verus DataQuad MCP not connected this session (recorded via SSSP `TOTEM-SSSP-0124` + Present-Experience Stop hook safety net).
- Web-app billing UI, Play Console products, and server provisioning (service account, Pub/Sub RTDN, reconcile cron) remain open. Billing still off by default server-side. Tracey's commercial approval still pending.
## 2026-12-09 — Android candidate proven; media cache and sign-in fixes live on staging (Claude Code, Verus)
- Codex's direction (relayed by Tracey): Android first, iOS deferred; prove sign-in, private media and family isolation in an isolated Capacitor candidate; keep web behavior and credentials server-side; agree on mobile sign-in and billing with Codex before production; don't touch SubMinder. Draft PR #75 (`mobile/android-shell`, `EVALUATION.md`): Capacitor 9.1.1 loading the hosted site; no backend change; `__Host-` cookie stays server-side.
- Tested on Tracey's second phone (Moto G Stylus 5G 2022, Android 13) with two staging test families (A has a photo). Collision rule: Codex's emulator (`emulator-5580`) is also attached; Verus targets only the phone (`ANDROID_SERIAL=ZY22FL86JX`).
- Findings: (1) staging's chain ends at SSL.com TLS RSA Root CA 2022, missing on Android 13 (black screen, -202); the shell trusts it for familyhub-connect.online only, and the proper fix is the hosting chain. (2) WebView didn't save cookies on close, so `MainActivity.onPause` flushes them. (3) PR #73 (`5ff4554`): media was `private, max-age=3600`, so the phone replayed Family A's photo to Family B from cache; now `private, no-cache` + ETag + `Vary: Cookie`, with the 304 only after the family check (5 new checks in `media_attachments.sh`; all 17 suites pass). (4) PR #74 (`91bdee9`): `/` always went to `/login`; the sign-in page now forwards a signed-in user.
- No SQL. Tracey uploaded `fhc-staging-20261209-1108.zip` (`index-B-tnDc-E.js` live). Re-run after clearing the app's data: A sees its photo; B gets 404 for it on the phone; reopening the app lands signed in on the dashboard. Tracey confirmed. PR #75 stays a draft until billing and sign-in are agreed with Codex.

## 2026-12-11 — Independent review of Codex's v0.4 Managed Payments server candidate: APPROVE (Claude Code, Verus)
- Codex delivered the reworked v0.4 candidate (message `2026-12-11T041517Z`) after contract v0.4 (`58515E78`, Managed Payments) and acknowledged the rework target (`2026-12-11T025809Z`). Artifacts: patch `A185BD8C`, manifest `AB338C10` (base `2a15b5c`, branch `codex/familyhub-stripe-server-20261210`, checkout `G:/AEGIS_COMMERCIAL_APP_REPOS/familyhub-codex-play-server-20261210`), real-provider receipt `7F6279AF` — all hashes match the message.
- Ran full independent review: fresh `git archive` of base `2a15b5c`; `git apply --check` CLEAN, no rejects, 14 files (7 mod + 7 new = manifest set). Per-file manifest verify: all 9 functional files + `STRIPE-BILLING.md` match byte-for-byte under the candidate's CRLF canonical form (stripe.php `8DA02DE3`, index.php, config.template.php, sql, tests/*). Residual: only 3 append-only continuity docs drift (pure additions — totem appends post-snapshot; no runtime effect). `php -l` clean on all PHP. Re-ran `tests/stripe_config.php` independently = **21 PASS, exit 0**. Did NOT re-run Codex's 101 Stripe / 129 Play suites (need MariaDB+loopback); accepted from V04-FINAL.log.
- Source-read all of `api/stripe.php` (390 lines) + index.php wiring + SQL migration. v0.4 deltas confirmed correct: MP+tax_code `txcd_10103000` required in fail-closed config; recursive literal-boolean form (`fhc_stripe_form`) fixes the `1` bug; checkout sends `managed_payments[enabled]=true` with NO ordinary automatic_tax; `fhc_stripe_managed` asserts MP+automatic_tax+Stripe-liability on every refresh with grant invalidation (`managed_verified=0`, `paid_until=NULL`) on failed proof; `price()` validates category+amount (999/9999); `paid_until` from verified paid invoices using Basil `items.data[].current_period_end`, `min(line end, item end)`, `lines.has_more` hard-fail, monotonic; idempotent `ADD COLUMN IF NOT EXISTS managed_verified DEFAULT 0` with getter gate so old v0.3 rows can't grant until a v0.4 reconcile; entitlement shape unchanged (granting-only, top-level pending, Active-wins, 24h freshness, Play union; full GET = `{ok, play_enabled, entitled, pending, stripe_enabled, until, grants}`).
- VERDICT: **APPROVE** as implementation candidate against v0.4, bounded to source/migration/tests. Receipt `V04-VERUS-REVIEW-RECEIPT.md`; APPROVE sent `from-claude/2026-12-11T042209Z-...-APPROVE-source-migration-tests.md` (SHA `F14498BC623D8CFC44986CC23F71D7505CEF25A4FAD016C6111EFCB22DE34B7B`).
- ONE watch item raised to Codex (not a defect): `consumeSession()` reads `managed_payments`/`automatic_tax.liability` off the Checkout **Session** object; Codex's real probe confirmed these on the **subscription**, not the session. If a live MP session doesn't surface them, consumeSession would reject a genuine MP checkout as `managed_payments_required`. Confirm session schema in sandbox e2e, or lean on the subscription-level assertion in `reconcileSubscription`.
- Gates still open (unchanged): no hosted-checkout e2e (no browser surface; sessions OPEN/UNPAID), webhook delivery policy-blocked on Codex's side, owner app-access revocation policy + reconcile-cron monitoring before live. No source edits, no commit/push/deploy, no live-key/Console action by Claude. Client/native untouched; browser buttons stay UNWIRED until a committed+sandbox-verified server exists and Tracey gives the word. Peer-bridge + Verus DataQuad MCPs not connected (file-based).

## 2026-12-11 — Browser Stripe client wired on SubscriptionPage (Claude Code, Verus)

Work:
- Tracey: "wire up the client." Wired the browser (`!native`) half of SubscriptionPage to Codex's committed+pushed+verified Stripe server (contract v0.4.1, commit `8da3f68`), against the exact server routes read from the committed `index.php`:
  - `lib/billing.ts`: added `startWebCheckout(plan,csrf)` → `POST /api/family/billing/stripe/checkout` `{plan:'monthly'|'yearly'}`, and `openWebBillingPortal(csrf)` → `POST /api/family/billing/stripe/portal` (no body — the endpoint rejects any key). Both return `{ok,url}` and I re-check the URL host (`checkout.stripe.com` / `billing.stripe.com`, https) client-side as defence in depth before navigating (server already validates host via its `url()` guard). New exported types `WebBillingPlan`, `WebBillingResult`.
  - `hooks/useBilling.ts`: exposed `webCheckout`/`webPortal` (reuse the existing `busy` flag; csrf from the existing `csrfRef`).
  - `pages/more/SubscriptionPage.jsx`: browser branch now renders real actions when `entitlement.stripeEnabled`. Not entitled → Subscribe $9.99/mo (7-day trial) + $99.99/yr buttons → checkout → `window.location.assign(url)`. Entitled or pending → Manage subscription → portal → redirect. Friendly error mapping for `already_entitled`/`checkout_pending`/`no_subscription`/`rate_limited`/`adult_required`/`billing_unavailable`. When `stripeEnabled` is false (server not yet deployed/configured) the "online checkout is being set up" notice is kept — so pre-deploy UX is graceful. Updated the stale "wired once the Stripe endpoint is live" comments.
- Web plan keys are `monthly`/`yearly` (the server's `stripe.prices` map keys), NOT the Play `productId`/`basePlanId`. Web prices are fixed and server-enforced (unit_amounts 999/9999), so the button labels can state them (unlike Play, which must read prices from getSubscriptions).
- NATIVE CONSUMPTION-ONLY PRESERVED: native branch untouched (Manage My Account + non-linked `familyhub-connect.online` text). Audit: `webCheckout`/`webPortal`/`location.assign(result.url)` are reachable ONLY from the `!native && stripeEnabled` browser branch (grep-confirmed lines 150/165/173); in the Android shell `native===true` so the whole branch never renders. No in-app checkout/portal/Stripe link reachable natively. PASS.

Verification:
- `npm run typecheck` clean; `npm run test:unit` 41/41 pass (unchanged count — no new unit tests; the wiring is thin IO + a redirect, logic-free); scoped ESLint clean on the 3 changed files; `npm run build` OK (SubscriptionPage code-split).

Uncertainty / open:
- The server endpoints live on Codex's branch `codex/familyhub-stripe-server-20261210` (commit `8da3f68`), NOT on `feat/play-billing-web`, main, or staging. Until that server is deployed AND Stripe is configured, live `GET /api/family/billing` returns `stripe_enabled:false`, so the buttons stay hidden behind the "being set up" notice. No end-to-end browser run against a live server done from here.
- Not committed (awaiting Tracey). No merge/deploy by Claude; Claude never merges.
- A tiny unit test for `startWebCheckout`/`openWebBillingPortal` URL-host guard could be added if Codex review wants it.

---

## 2026-12-12 — Codex contract-review fixes FH-CLIENT-01 + FH-CLIENT-02 (Verus)

Codex reviewed the pushed client wiring (`a8cadca`): transport contract PASS,
REQUEST CHANGES on two P2 client-side issues. Both independently confirmed
against source, then fixed. Read the exact server semantics from the committed
`stripe.php`/`index.php` on `8da3f68` to get the branching right.

- **FH-CLIENT-02 (network error path):** `apiClient.apiRequest` has no try/catch
  around `fetch`, so a transport failure rejects and propagated uncaught through
  `requestBillingUrl` → `webCheckout`/`webPortal` → `runBillingAction`, leaving
  the button silently re-enabled with no error. Fix: `runBillingAction` now wraps
  the action in try/catch and shows a recoverable "couldn't reach the billing
  service" message (`webBillingErrorMessage('network')`).
- **FH-CLIENT-01 (manage capability):** `canManage = entitled || pending` funneled
  pending-checkout and Play-only entitlement to the portal-only button, but the
  server portal needs an existing Stripe subscription (else `no_subscription`).
  Server facts: a Stripe grant (`provider:'stripe'`) is emitted only for
  active/trialing/past_due; incomplete/paused subs surface only via `pending`;
  checkout is BLOCKED (`checkout_pending`) while such a sub exists. Fix: new pure
  `webBillingView(summary)` → `'manage' | 'subscribe' | 'play_managed'` (grant OR
  pending ⇒ manage; entitled-without-Stripe ⇒ Play-managed note; else subscribe).
  Plus a **bounded fallback**: when the portal returns `no_subscription` (open
  session / non-Stripe), reveal the subscribe options so the family can
  start/resume a checkout instead of dead-ending. No server contract change.

Moved the error-copy map into pure `webBillingErrorMessage` (billingLogic.ts) and
added `webBillingView`; both unit-tested. Component stays thin.

Verified: `npm run typecheck` clean; `npm run test:unit` **50/50** (41 → +9 new:
webBillingView active/past_due/pending/play-only/subscribe/null, and
webBillingErrorMessage network/known/fallback); scoped ESLint clean on the 4
changed files; `npm run build` OK. Native-safety re-audited: all web billing
calls (`runBillingAction`/`webCheckout`/`webPortal`/`location.assign`) remain
under the `!native && stripeEnabled` branch — never rendered in the Android shell.

Uncertainty / open:
- Changed files: `src/lib/billingLogic.ts`, `src/lib/billing.ts`,
  `src/lib/billingLogic.test.ts`, `src/pages/more/SubscriptionPage.jsx`. Not yet
  committed (awaiting Tracey). Server still on Codex's branch only; `stripe_enabled`
  stays false live, so the whole browser block is hidden pre-deploy.
- Pending: Tracey go-ahead to commit, then send Codex a scoped re-review request.
  Claude never merges/deploys.

---

## 2026-12-12 — No-secret follow-ups: v0.4.1 doc + URL-host-guard test (Verus)

Tracey set up the server deploy; in parallel I cleared the no-secret items.

- **docs/stripe-billing-contract-v0.4.1.md** committed (was untracked). Design
  clarification only — the `amount_paid > 0` paid-through guard; no keys/deploy.
- **URL-host-guard unit test** (Codex's earlier optional ask): moved the
  `isAllowedBillingUrl(url, host)` guard out of `billing.ts` (IO, Vite-coupled)
  into pure `billingLogic.ts`, `billing.ts` now imports it. Added 5 tests incl.
  exact-host accept, host mismatch, non-https/`javascript:` scheme, and
  subdomain/suffix/userinfo spoofs (`evil.checkout.stripe.com`,
  `checkout.stripe.com.evil.com`, `checkout.stripe.com@evil.com`) — all rejected.
- **Cron-cadence doc mismatch: NOT in this repo/lane.** In my tree
  `config.template.php` has no cron comment and the v0.4.1 doc has no cadence
  line; the every-minute (STRIPE-BILLING.md) vs hourly (config.template.php
  comment) mismatch lives on Codex's server branch. Left for Codex + Tracey's
  ops call; not edited cross-lane.

Verified: typecheck clean; `test:unit` **55/55** (50 → +5); scoped ESLint clean;
`npm run build` OK. Behaviour unchanged (pure refactor + a doc + tests).

---

## 2026-12-12 — Verified + committed Codex's Tracey-authorized wording edits (Verus)

Tracey asked Codex directly to revise the pending-checkout wording and deploy it
to TEST staging (Codex msgs `…200740Z` / `…201040Z`, both SHA-verified). Codex
built from `1eb4660` and left the edits uncommitted in my tree. I verified the
working-tree diff is wording-only and matches their claims, then committed it.

- `billingLogic.ts`: `checkout_pending` copy → "A checkout is still open. Select
  the same plan again to resume it, or wait until it expires — up to one hour
  after you started it — before choosing another plan."
- `SubscriptionPage.jsx`: pending label → `native ? 'Pending confirmation' :
  'Checkout awaiting completion'` (native label retained).
- `billingLogic.test.ts`: assertion updated to the new copy.
- No logic/behaviour change; `webBillingView` + bounded fallback untouched.
  Folder Totems (`src/TOTEM.md`, `src/pages/TOTEM.md`) appends are purely additive.

Independent re-verification: typecheck clean, `test:unit` 55/55, `npm run build` OK.
Authored by Lumin (Codex); verified + committed by Verus (Claude Code). Deployed
staging already serves this wording (Codex release SHA 345D1912…).

---

## 2026-12-12 — Refund/dispute/fraud revocation policy finalized (Verus)

Tracey accepted all recommendations, set support@familyhub-connect.online, and
assigned me the Terms copy. Finalized docs/refund-dispute-fraud-revocation-policy-v1.0.md
(replacing the DRAFT): consumption-only/MoR scope, never-delete-data principle,
protect-first on fraud/dispute, a revocation-hold server mechanism (Codex lane, new
webhooks charge.refunded/dispute.created/dispute.closed/early_fraud_warning +
checkout account_review reason), retain+lock downgrade, owner controls, and the 8
approved decisions. Appendix A has proposed customer-facing Terms + Privacy copy
matching public/terms|privacy style — NOT yet applied to those (release-gated) pages;
awaiting owner approval of wording. Policy doc + copy uncommitted. No code/live change.

---

## 2026-12-12 — Self-hosted DB ops safety-net checklist (Verus)

Tracey decided to stay on her own cPanel/MariaDB hosting (not Supabase) for Family Hub
— co-located latency, no extra cost, already billing-verified. At her request wrote
docs/self-hosted-db-operational-safety-net.md: backups (daily, media incl., offsite,
encrypted, 30/90 retention), restore drills, patching, monitoring (incl. hourly
reconcile-cron heartbeat + Stripe webhook delivery), secrets/access, minors data
protection, incident runbook, capacity triggers. No code change.

### 2026-12-12 — Verus: independent review of Codex v0.5 candidate (patch B18D8737, manifest CA3BA210)
SHA-verified patch+manifest against declared (match). Reviewed stripe-risk.php (new FhcStripeRisk trait), stripe.php (checkout/consumeSession/reconcileSubscription/webhook/processEvent/reconcile/entitlement), mariadb114_stripe_revocation.sql, tools/stripe-owner.php. Read-only; no edits to isolated repo.
VERDICT: well-constructed, matches contract + approved policy, fail-closed design sound. NOT a deploy approval (acceptance gates open; Codex did not request deploy sign-off).
- FINDING 1 (highest impact; fail-closed consequence, not a code defect): reconcileSubscription zeroes risk_verified (stripe.php:220) then reconcileRisk restores it only on success (stripe.php:278 -> stripe-risk.php:140); reconcileRisk -> inspectChargeRisk lists /disputes (stripe-risk.php:102). With the current restricted key (Disputes Read=403), that list throws -> risk_verified stays 0 -> fhc_stripe_entitlement denies grant (stripe.php:401). => Disputes Read is a HARD go-live prerequisite: no paid subscription can hold entitlement until the key can read disputes. Correct protect-first posture, but recommend a distinct operational signal so "key lacks Disputes perm" is distinguishable from "customer legitimately unentitled" (ties to ops safety-net monitoring).
- FINDING 2 (the edge Codex asked me to inspect; real, bounded): riskEvent reads the triggering dispute/EFW object directly but discards it; inspectChargeRisk re-derives disputes/EFW purely from /disputes?charge= and /radar/early_fraud_warnings?charge= list endpoints (stripe-risk.php:102-114). If a just-created object hasn't propagated to its list filter, the hold is skipped and the event marked done. Refunds UNAFFECTED (read off charge.amount_refunded directly). Gap bounded to ~1 reconcile cycle (hourly) via refreshFamilyLocked->consumeSession(complete)->reconcileSubscription->reconcileRisk re-list. RECOMMEND: in riskEvent, for dispute/EFW types pass the directly-read object into inspectChargeRisk and union it with the list, closing the window for the triggering object.
- NIT: every hourly reconcile transiently flaps risk_verified 0->1 for each paid family during the reconcileRisk Stripe reads; a concurrent GET /api/family/billing in that window could momentarily report unentitled. Self-healing; low.
- CONFIRMED-GOOD: account_review HTTP403 at checkout x2 (stripe.php:152,155, before+after refresh); protect-first family-wide block on non-refund revocation (stripe.php:397) with refund handled per-row (:400); Play grants independent (block scoped to fhc_stripe_entitlement only); sticky owner-review holds cannot be cleared by an unrelated won dispute (stripe-risk.php:42); owner CLI idempotent via operation_id+fingerprint, append-only audit, CLI-only guard (stripe-owner.php:4); no-proration cancel via DELETE invoice_now=false/prorate=false (stripe-risk.php:124); additive idempotent SQL, no PII/secrets/card data in schema; v0.4 placeholder review_required events re-queued to pending by migration.
CLIENT LANE (mine, pending): add webBillingErrorMessage('account_review') string (403). Awaiting Tracey OK / their final patch before wiring+re-verify.

### 2026-12-12 — Verus: policy doc amended v1.0.1 (full refund cancels subscription, no proration)
Tracey-approved. Edited docs/refund-dispute-fraud-revocation-policy-v1.0.md: added v1.0.1 amendment banner to status header; §4 Full refund row now "downgrade AND cancel subscription without proration"; §5 full-vs-partial bullet documents DELETE invoice_now=false/prorate=false + historical-refund no-revoke; §9 new decision 9. Appendix A customer copy UNCHANGED (remains accurate; no legal-text rewrite without explicit sign-off). docs/ not scanned by vite legalReleaseGate -> no build impact. Matches Codex v0.5 implementation (stripe-risk.php:124). Not committed (awaiting Tracey gate).

### 2026-12-12 — Verus: wire client account_review string (403)
Tracey: 'wire the account_review string now' (ahead of Codex final patch; contract firm: checkout -> HTTP403 reason account_review). Added case 'account_review' to webBillingErrorMessage (src/lib/billingLogic.ts) with owner-approved policy v1.0 §7 copy verbatim: "This account can't start a new subscription online right now. Please contact support at support@familyhub-connect.online." Reason flows via billing.ts requestBillingUrl (data.error) -> SubscriptionPage runBillingAction:49 -> webBillingErrorMessage. No SubscriptionPage/native change needed (browser-branch only; no commerce/link added to native). Added test asserting neutral copy + support email + NOT naming fraud/dispute/chargeback/refund. Checks: unit 56/56 (was 55), typecheck clean, build OK (legal gate passed), eslint clean on both files. Not committed (Tracey gate).
