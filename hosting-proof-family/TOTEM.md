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

### 2026-12-10 — Stripe server candidate (local)
- Added sql/mariadb114_stripe_billing.sql, api/stripe.php, config and packaging wiring. Apply schema before deploying module; no deployment performed. See STRIPE-BILLING.md for interface, retry/recovery and activation prerequisites.
- Verified isolated MariaDB/PHP: Stripe 92 checks and existing Play 129 checks pass; 14 config checks pass. Fake Stripe HTTP service; real sandbox remains unverified. Live activation defaults disabled; risk events require operator review.

### 2026-12-10 — v0.4 Managed Payments candidate
- Stripe requires configured managed_payments=true and tax_code=txcd_10103000, validates expanded product and session/subscription tax liability, serializes literal booleans. Old grants require fresh verification via additive managed_verified migration; failed provenance clears Stripe grant without touching Play.
- Configuration/serialization21PASS; real MariaDB/PHP Stripe101PASS0FAIL. Full results in external V04-FINAL.log. Real restricted-key provider probes cover create/replay/portal with open unpaid sessions only. Not completed candidate-route sandbox acceptance. No deployment or source publication.

### 2026-12-11 — Codex: real sandbox receiver and aligned listener
- Tracey authorized API alignment, local receiver and continued sandbox testing. Listener PID64904 reports2026-11-18.endive; PHP receiver PID78928 loopback8787; isolated MariaDB11.4 fhc-stripe-sandbox-20261211 loopback33068. Existing source implementation unchanged.
- Candidate monthly/yearly route checkout/replay/pending-without-grant PASS. Real restricted-key reads confirm exact prices and Managed Payments/automatic-tax/Stripe-liability. Separate candidate-bound expiry event evt_1Uld9XLLKFLplB2ZvPeNv6rc deliveredHTTP200, inboxdone/attempt1, pendingfalse/entitledfalse. Private reconcile processed3/failed0.
- Evidence C:/Users/TraceyPrutch/Documents/Codex/2026-12-11/g-aegis-commercial-app-repos-familyhub/outputs/familyhub-sandbox-progress-20261211.json SHA25602FDE4A2C188C95D76D07FAE07DF09CF2CC14F1F31BFA48B7D986D63EF43B13C.
- Hosted completion remains Verus-owned and unperformed. Auto-review rejected bridge handoff of checkout URLs/account-session metadata; explicit user approval requested and pending. No handoff sent. Trial/renewal/portal/failure acceptance still open. Local test resources remain running; no scheduled job, deploy/live/commit/push/client-native changes.

### 2026-12-11 — Codex: authoritative completed sandbox purchase evidence
- Verus39CA0CC9 reports Tracey completed both fresh hosted checkouts. Independently verified Sessioncomplete; monthlytrialing/yearlyactive; MP/automatic-tax/Stripe-liability true on completed session AND subscription, exact owner/customer/family/reservation/price binding; managed_verified1. Candidate entitledtrue/pendingfalse, granting-only Stripe TRIALING/ACTIVE.
- Six completion/subscription/invoice signed deliveries listenerHTTP200, inboxdone/attempt1. HMAC/version/mode/account-when-present verified before inbox insertion; original raw/signatures not retained, no retrospective HMAC recomputation. Unsigned400, anonymousportal401, repeatcheckout409already_entitled; private candidate portal issuance200 both. Reconcileprocessed3/failed4: four unrelated account-stream expiry events pending/unbound_checkout, separate from nine bound done events.
- Completion receipt outputs/familyhub-completed-checkouts-20261211.json SHA7717C8B3B289BF7E1468C762B1F516F910E390665CDDF8EB00530C6D8CE6E065 (under projectless Codex workspace); sent Verus bridgeE0AB0BE5A11EFB3039C6ABEED79C509D862B2E8E6DD661096CC559E93F0CBF25.
- Watch: monthly zero-dollar paid invoice yields paid_until=trial_until2026-12-19T02:02:40Z, contrary to requested NULL expectation. Trialing grant uses trial_until; explicit past-trial/future-paid bound test denies. Nine real grant-helper gate checks PASS using rolled-back local transactions; no lifecycle time-travel claim. Gates receipt9F42A8A55EFB00C48D690D61F82C758604CD69A72E22F3F99501A010D1E4AD93. Yearly paid invoice supports until2027-12-12T02:04:59Z.
- Independent review requested. Actual renewal/trial-end/provider failure/recovery/portal browser actions/real duplicate redelivery remain unverified. No source implementation edits, source publication, deployment, live activation or client/native changes. Local test receiver/listener/database remain running.

### 2026-12-11 — Codex: v0.4.1 positive-payment hardening and real lifecycle progress
- Verus independently verified prior completion e2e and ruled v0.4 zero-trial-paid_until safe/contract-faithful; supplied Tracey-approved v0.4.1 positive amount_paid clarification. Implemented only positive-integer amount_paid filter plus recomputation from current verified invoices (clears old zero-derived proof); realistic fixture amount_paid and required zero-trial/later-positive regressions. No schema/client/native changes.
- Red104PASS1expectedFAIL; greenStripe105PASS0FAIL/Play129PASS0FAIL/config21PASS. PHP lint, host bash syntax, reversepatchcheck, whitespacePASS. Test containers cleaned up. Delta patchFAEA9F618A6231989E089AF207C26476EC9FEFFF2C8AB73AE2BF7AB1B094F04B; manifest1EA9F2503A9A536D2AE48EFE4593E774DEC933AC16FA8FF9E3D3109625D03DBD. Under projectless Codex outputs, sent Verus re-reviewAC6C938230B10E7F8E6F46A8152015AAF55849A8F61C0986A0774485D7029D1C.
- Real preclock refresh trial paid_untilNULL/trialgrantunchanged, yearlyboundunchanged. Existing monthly customer clock_1UlgjvLLKFLplB2ZkZXl2lXe attached via supported current API. Real trial conversion positiveinvoiceACTIVE until2027-01-19T02:02:40Z; real monthly renewalACTIVE until2027-02-19T02:02:40Z. Stripeclock advances provider time only; appwallclock unchanged, no full realwall expiry claim.
- Exact fresh real signed delivery replay200duplicate, bodyhash/attempt1 unchanged; temporary raw/signature capture removed and receiverrouter restored. Separate older CLI sameeventid renderedchangedbody409event_conflict retained original row; watch separate, no source fix bundled.
- Tracey explicitly approved portal bearer-link disclosure; new URLs sent VerusA3215BBA19B5DBB0D9C67F6B843194DC8B34A77D43B29D969D7BEEAF1F81F56B. Managed Payments rejected API default_payment_method update; decline test method attached but unused, original default unchanged, next failureclock NOTadvanced. Requested monthly declinecard update through portal before failure/recovery and later cancellation. Browser update/cancellation, failure/recovery and independent v0.4.1 review pending. Four unboundaccount retry events remain separate.
- Lifecycle progress manifestCD084D6E8DC2B369A1D286147DB5CAF326E8955CF57FA9CD6EDE164011A2C134. Listener64904/receiver78928 running; no commit/push/deploy/live/accounttax/program changes.

### 2026-12-11 — Codex: real sandbox failure, recovery and portal cancellation PASS
- Tracey completed monthly portal payment-method update. Stripe read confirmed subscription/customer selectedtest0341. Existing monthlyclock advanced renewal+collection; real invoice in_1UlhDbLLKFLplB2ZBugRWCgh open/amountpaid0, provider/candidatepast_due, priorpaidbound2027-02-19T02:02:40Z notextended. Signedfailureevt_1UlhE5LLKFLplB2ZhdF8R0EY done/attempt1/listener200.
- Tracey restored subscriptiontest4242 via portal; overdueinvoicepayment notoffered. MP rejected invoicepay with explicitpaymentmethod; provider-required noadditionalparameterpay succeeded amountpaid1085. Recoveryevt_1UlhHdLLKFLplB2ZuCxAOdBn done1/200; candidateACTIVE paidbound2027-03-19T02:02:40Z. Customerdefault0341 remained, subscriptiondefault4242 tookprecedence; no API subscriptionoverride or outofbandpayment.
- Tracey scheduled periodend cancellation through candidateportal. Captured activegrant beforeend; advanced existingclockpastcancel. Provider/candidatecanceled, reservationclosed, candidateentitledfalse/pendingfalse/untilnull/grants[]. Deletedevt_1UlhJZLLKFLplB2Z18tVxO3v done1/200. No newpositiveinvoice oncancel. Yearlyunchangedactive/entitled through2027-12-12T02:04:59Z.
- Summary under projectless Codex outputs/familyhub-failure-recovery-cancellation.json SHA256D117C5A13EA47D098F9B497A1F7946FFDC645C9AE7B7957D5104DE21BB24C15E; subreceipt hashes included. Sent Verus independentreview bridge82744695DDF9712F97DB2E96D01B6DA09F952641A40AF19614830B55DD376071. Reviewpending for this new phase; priorv041source/conversion/renewal/duplicate alreadypeerAPPROVED/verified.
- Current inbox23done/4pendingunbound_checkout (strayaccounteventsseparate). Source3AE6AF001EDE988BA13A4988487FC74ABE23D269D6384621381B4BE653958BC4 unchanged. Provider testclockonly, applicationwalltimeunchanged: no fullwall expiry claim; failureactualAPI retains priorpaidgrant relative to hosttime. No sourceimplementationedits/commit/push/deploy/live/accounttax/program/hostclockchanges. Listener64904/receiver78928 remainrunning.
