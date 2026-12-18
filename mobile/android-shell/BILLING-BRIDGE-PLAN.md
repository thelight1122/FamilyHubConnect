# Play Billing native bridge — Implementation Plan (2026-12-09)

Status: **scaffold committed, unbuilt.** Native plugin, gradle dependency and
manifest permission are in place; no APK has been built and nothing has run on
a device. This plan is for Codex review before deeper work (governance: a live
change still needs its own Implementation + Audit plan and unanimous consent).

## Why a native bridge

Google Play requires Play Billing for digital subscriptions bought inside the
app. Family Hub's server side (contract v0.1) is built and independently
verified by Codex at `feat/play-billing-server` @ `95a5d21`
(F001 VERIFIED_CLOSED, PASS=102). The native bridge is the missing client half
on `candidate/android-capacitor`.

## Principle: thin native, no backend change

Carried from `mobile/android-shell/EVALUATION.md`: the app is the same site in a
WebView; the `__Host-` session cookie stays first-party, httpOnly and
server-side; the app stores no tokens.

So the **web app** (which holds the cookie) makes all authenticated server calls,
and the **native plugin** does only the Google Play Billing dance and returns the
`purchaseToken`. The plugin never reads the cookie and never stores an account
token. Acknowledgement is the server's job (it acknowledges via the Google Play
Developer API in `play/verify` / `play/reconcile`), so the plugin does not
acknowledge.

## Server contract v0.1 surface (from feat/play-billing-server)

| Endpoint | Caller | Purpose |
|---|---|---|
| `GET /api/family/billing` | web | current entitlement (`grants[]`: product_id, state, until) |
| `POST /api/family/billing/play/launch` | web | `{productId, basePlanId, offerId?}` → `{ref,…}`; 409 `already_entitled`, 429 `rate_limited`, 400 `product_not_allowed`. Writes `fhc_billing_launches` (30-min `ref`). |
| `POST /api/family/billing/play/verify` | web | `{purchaseToken, productIds?[1]}` → verifies with Google, binds token to family, records purchaser, supersedes old grant when it becomes granting. |
| `POST /api/billing/play/rtdn` | Google Pub/Sub | real-time developer notifications |
| `POST /api/billing/play/reconcile` | cron | drains the RTDN inbox |

`ref` is passed to Play as `obfuscatedAccountId`, correlating the purchase to the
launch (and thus the family) for the server and for RTDN.

## Native plugin (FamilyHubBillingPlugin.java) — methods

- `isAvailable()` → `{available, reason?}`
- `getSubscriptions({productIds})` → `{products:[{productId, offers:[{basePlanId, offerId, offerToken}]}]}`
- `purchase({productId, offerToken, obfuscatedAccountId})` → `{cancelled, purchaseToken?, productId?, acknowledged?, state?}`
- `queryPurchases()` → `{purchases:[{productId, purchaseToken, acknowledged, state}]}` (restore)

TS contract: `billing-bridge/family-hub-billing.ts`.

## End-to-end purchase flow

1. web `GET /api/family/billing` — already subscribed? show status, stop.
2. web `POST …/play/launch {productId, basePlanId, offerId?}` → `{ref}` (handle 409/429/400).
3. native `getSubscriptions({productIds:[productId]})` → `offerToken` for that basePlan/offer.
4. native `purchase({productId, offerToken, obfuscatedAccountId: ref})` → `purchaseToken` (or `cancelled`).
5. web `POST …/play/verify {purchaseToken}` → entitlement granted (or `pending`).
6. restore: native `queryPurchases()` → re-POST each `purchaseToken` to `/verify`.

## What is NOT done yet (open)

- **Build & device test.** APK not built; plugin not compiled against Billing
  Library 7.1.1; nothing run on a device. Needs Android Studio / gradle build
  then a licensed tester on a Play **internal testing** track.
- **Web-app side.** The billing UI + the `launch`/`verify` calls + the
  `registerPlugin('FamilyHubBilling')` guard live in the web app (`src/`), not
  this shell — a separate change on the web branch.
- **Play Console setup.** Subscription products + base plans/offers whose IDs
  match the server `play.products` config; a licensed-tester account; the
  internal testing track.
- **Server provisioning.** Play products, service account for the Developer API,
  Pub/Sub topic + push subscription for RTDN (`rtdn.audience`/`push_email`), the
  reconcile cron (`reconcile_key`). Still off by default server-side.
- **Capacitor registration.** Capacitor auto-discovers `@CapacitorPlugin` classes
  in the app module; confirm the plugin is exposed on `window.Capacitor.Plugins`
  in the WebView to the **remote** origin after `cap sync`.
- **Plugin review items for Codex:** the single-`pendingPurchase` slot (one
  purchase at a time); re-querying ProductDetails inside `purchase()`; mapping
  `state`/`cancelled` for the PENDING path; whether `enableOneTimeProducts()` is
  the right `PendingPurchasesParams` for a subs-only app.

## Related open server findings (Codex audit, not bridge work)

Tracked for a later gated billing increment on `feat/play-billing-server` (fixing
them now would invalidate the verified recheck):

- **F004 (reproduced):** `/api/billing/play/reconcile` selects
  `… WHERE status IN ('pending','unbound') ORDER BY received_at LIMIT 200`
  (index.php ~3239). A wall of stale `unbound` unknown-token rows (retried 7
  days) crowds out a newer bound `pending` row → starvation. Fix direction:
  drain bound `pending` rows first, then fill the budget with `unbound`; add a
  `next_attempt_at` backoff so repeatedly-retried unknowns don't monopolise the
  batch; add a 201+ row regression.
- **F002 (source-confirmed):** `fhc_billing_rate_ok` is COUNT-then-INSERT
  (index.php ~524) — a TOCTOU race lets concurrent calls both pass the limit.
  Fix direction: atomic/locked window bucket.
- **F003 (source-confirmed):** a swallowed logout failure can leave a session
  alive while the UI says "signed out" — a real risk on shared devices and in
  Child mode. Fix direction: check affected rows / surface the failure.
