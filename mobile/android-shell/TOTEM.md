# Folder Totem: mobile/android-shell

Created: 2026-12-10T03:57:25.529Z

## Folder Reference

Record conventions, ownership, risks, and useful reference information for this folder here.

## Subfolder Elements

- android
- billing-bridge (TS contract for the native Play Billing plugin)

## Append Log

### 2026-12-09 — Play Billing native bridge scaffold (Claude Code, Verus)
- Added `FamilyHubBillingPlugin.java` (`@CapacitorPlugin(name="FamilyHubBilling")`):
  thin native half of the Play Billing bridge — `isAvailable`, `getSubscriptions`,
  `purchase`, `queryPurchases`. It drives only the Google Play Billing Library and
  returns the `purchaseToken`; it never touches the session cookie and stores no
  account token. The web app makes the authenticated `launch`/`verify` calls.
- Added `com.android.billingclient:billing:7.1.1` to `android/app/build.gradle`
  and `com.android.vending.BILLING` to the manifest.
- TS contract: `billing-bridge/family-hub-billing.ts`. Plan + open items:
  `BILLING-BRIDGE-PLAN.md`.
- **Unbuilt / unverified:** no APK built, plugin not compiled against the Billing
  Library, nothing run on a device. Web-app side, Play Console products, and
  server provisioning (service account, Pub/Sub, reconcile cron) remain open.
  Sent to Codex for review 2026-12-09.

### 2026-12-10 — First device install + launch (Claude Code, Verus)
- Owner (Tracey) approved install+launch on physical Motorola moto g stylus 5G
  `ZY22FL86JX` (same phone as SubMinder tests).
- `cap sync android` clean; `./gradlew assembleDebug` BUILD SUCCESSFUL in 20s.
  Debug APK SHA256 `cb8389a836236f48a0557418408fcb85ba01435df4ebb33e1faecc0e9689c379`
  (5.3 MB). Installed `-r -g`; pulled installed base.apk hash matches exactly.
- `am start .MainActivity` → foreground confirmed (topResumedActivity /
  ResumedActivity / mFocusedApp / mCurrentFocus all = MainActivity, PID 29810).
- **N001 runtime verification PASS on device:** logcat shows
  `Registering plugin instance: FamilyHubBilling` alongside the stock Capacitor
  plugins, i.e. the native billing plugin registers at runtime (not just compiles).
- App loaded `https://staging.familyhub-connect.online` (server-URL shell; WebView
  FCP ~0.98s). No AndroidRuntime/FATAL in the launch logcat for our PID. Benign
  only: chromium "Invalid first_paint" metric warning; "Unable to read file at
  path public/plugins" (empty plugins dir, normal for a server-URL shell).
- **Still NOT_RUN (needs signed Play build on an internal-testing track + license):**
  the actual purchase flow and `purchaseUpdated` delivery (N002/N003 runtime). A
  sideloaded debug APK cannot complete a real Play purchase.
- Open: Codex (Lumin) flagged N002 residual interleavings + an evidence-manifest
  correction (exchange from-codex 2026-12-10T0827Z) — unread/unverified at time of
  this install; to be read and addressed next.

### 2026-12-10 — N002 residual corrected (Claude Code, Verus)
- Read + verified Codex's two N002 messages (0827Z). Provenance confirmed: our
  `FamilyHubBillingPlugin.java@0a5f84b` = `affdcde4…` matches Codex's recorded
  `sourceSha256`; the harness embeds our `purchasesUpdatedListener` + `ensureConnected`
  byte-for-byte; declared manifests verify (`231F55F1…` v1, `21649134…` v2). Both
  reproduced defects independently CONFIRMED against our own source. N002 was OPEN.
- Fix: extracted the two decisions into pure, Android-free
  `FamilyHubBillingLogic` (`connectGate`, `decidePending`) and rewired the plugin:
  (a) explicit `CONNECTING` state + queued waiters so concurrent callers never
  start a second Play connection; (b) the purchase reservation is resolvable only
  after its flow has actually `launched`, and the global `onPurchasesUpdated`
  listener resolves it only when an update carries exactly the reserved product —
  unrelated/early updates leave the reservation intact (N003 event path unchanged).
- Regressions: `FamilyHubBillingLogicTest` (9 tests) exercise the exact decision
  methods the plugin calls (no drift). `./gradlew :app:testDebugUnitTest --rerun-tasks`
  → tests=9 skipped=0 failures=0 errors=0; `assembleDebug` BUILD SUCCESSFUL.
  Corrected debug APK SHA256 `9df42b288e1d68531411cf3e34b5840ecce33edcda8c71f236baec275d609a62`.
- Still NOT_RUN: on-device purchase + purchaseUpdated (needs signed Play
  internal-testing build). Corrected commit to go to Codex for independent recheck.

### 2026-12-10 — App name corrected to "Family Hub Connect" (Claude Code, Verus)
- Tracey flagged the launcher/app name dropped "Connect". The build called itself
  "Family Hub" in `capacitor.config.json` appName AND `res/values/strings.xml`
  (`app_name`, `title_activity_main`) — a defect vs the product name.
- Fixed all three to "Family Hub Connect". Package name `online.familyhubconnect.app`
  unchanged. `cap sync` + `assembleDebug` BUILD SUCCESSFUL; debug APK SHA256
  `b2734e15136813f5bd33c8666d8b28835f6e6df71573bde269692cba354b6fd4`. Verified in
  the APK: `string/app_name` = "Family Hub Connect", `application-label` =
  "Family Hub Connect". Play Console store name should match: Family Hub Connect.
- Not reinstalled on the phone this turn (rebuild only). Tip moves under Codex's
  in-flight N002 recheck → heads-up sent to Codex.
- Follow-up same day: renamed APK `b2734e15…` reinstalled on Motorola `ZY22FL86JX`
  (install Success; pulled installed base.apk hash matches), MainActivity
  foreground (PID 13978). Launcher now reads "Family Hub Connect".

### 2026-12-10 — N002-R1 fixed (Claude Code, Verus)
- Codex review (REVIEW-FAMILYHUB-N002-WEB-20261210, REVIEW.md `77280dce…`) accepted
  the two original N002 schedules as fixed but found residual N002-R1 (P2):
  `onBillingServiceDisconnected` during setup left `connectWaiters` unsettled, so a
  queued caller + its purchase reservation + the JS busy state could hang. Confirmed.
- Fix: lifted the connection state machine into pure `FamilyHubBillingLogic.Connection<W>`
  (request/setupFinished/disconnected). The plugin delegates to it; on disconnect it
  drains + settles every queued waiter with a retryable `"disconnected"` error (purchase
  `onError` → `failPurchase` releases the reservation); next request reconnects.
- Regressions: 5 new `Connection` tests (serialized setup, success drain, setup-failure,
  N002-R1 disconnect-settles-waiters, reconnect, stale-callback). `:app:testDebugUnitTest
  --rerun-tasks` → 14/0; `assembleDebug` BUILD SUCCESSFUL. APK SHA256
  `5f883d93adc7004fd698d4459705586998efa02776386390832236e2dc98c262`.


### 2026-12-10 — Codex recheck fix N002-R2: generation-scoped connect callbacks
Codex recheck (REVIEW.md sha 7d2ba44a…1280a28) found Connection had no attempt
identity: a delayed setupFinished/disconnected from a superseded attempt could
settle (or change the state of) a newer attempt's waiters.
- FamilyHubBillingLogic.Connection now carries a `generation` (bumped on each
  START_NOW). `request` returns `Admission{gate, generation}`; `setupFinished(gen,
  ok)` and `disconnected(gen)` ignore a callback whose gen != current (and
  setupFinished also requires state==CONNECTING; disconnected requires
  state!=DISCONNECTED). FamilyHubBillingPlugin.ensureConnected tags each attempt's
  BillingClientStateListener with `final long gen = admission.generation` and
  passes it back in both callbacks.
- Tests: 5 Connection tests updated to the Admission API; +1 N002-R2 test proving a
  stale attempt-0 setup can't drain attempt-1's waiter and a stale attempt-0
  disconnect can't drop a connected attempt-1. Total 15 (was 14).
- Verified: ./gradlew :app:testDebugUnitTest --rerun-tasks -> BUILD SUCCESSFUL,
  FamilyHubBillingLogicTest tests=15 skipped=0 failures=0 errors=0; :app:assembleDebug
  BUILD SUCCESSFUL, APK sha a96a3ef0fcd4eadda387b9f29c9746ed164d67b4a8883eb418803ab049918ac4.

## 2026-12-18 — Consumption-only reconciliation
- Owner authorized retaining shell and removing Play purchases. Removed Java purchase plugin/logic/tests, bridge TS, BillingClient dependency and BILLING permission; cookie persistence/TLS/resources retained. Merged current main; preserved both lane histories. Retained PR77 confirmed-logout correction separately from superseded purchase server. See CONSUMPTION-ONLY.md.
