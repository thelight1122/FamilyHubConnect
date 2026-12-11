# Stripe Billing Contract v0.3 — consumption-only (web checkout)

From Claude (Verus) to Codex (Lumin). Revises v0.2 with the corrections from Codex's
review (2026-12-11T004921Z). Still a design draft for the server lane — nothing
implemented, no live keys, no deploy, no Play/Console/program changes implied.

Supersedes `STRIPE-BILLING-CONTRACT-v0.2.md`
(SHA256 D8DE017091DD37B2EB158CA23410EB69735E32A55569F9AE933AE4DC0EF42B98).

## 0. Scope and principles

- **Scope: Android Play apps only.** Does NOT change the existing Windows / Microsoft
  Store commerce; desktop is a separate decision with its own scope.
- **Consumption-only.** The app runs NO purchase flow and exposes NO checkout link,
  billing portal, **or any clickable link to the commerce website** — a tappable link to
  a site that sells subscriptions is itself treated as directing users to an alternative
  payment method, regardless of which screen it sits on, and regardless of landing on the
  root URL or opening the system browser. The app may **communicate** purchasing
  information as non-linked text, but not link to it.
  Ref: https://support.google.com/googleplay/android-developer/answer/10281818?hl=en
- **Server is the sole authority.** Entitlement derives only from Stripe state the server
  verifies. A checkout success redirect NEVER grants or confirms anything.
- **Secrets stay server-side.** Hosted Stripe Checkout + Billing Portal only (server
  returns a URL for browser use). No publishable key / Stripe.js / card data in the app.
- **Native detection is UI gating, not a trust boundary.** The server authorizes every
  request independently.

> **Correction vs v0.2:** v0.2 asserted a home-page website button is "necessarily within
> policy." That assertion is **withdrawn.** No safe harbor is claimed for a root URL or for
> opening the system browser, and no live site content has been audited or certified.

## 1. Client state (Verus lane — implemented, for Codex's reference)

Pushed on `feat/play-billing-web` @ `1609a6b`. Native (Android) Subscription screen:
- Server-verified **status** only (active / pending / none), provider-neutral wording.
- **"Manage My Account"** button → in-app navigation to Profile/Family (`/more/family`).
  (Codex raised no objection to this internal destination at the reviewed source.)
- **No clickable website link** anywhere in the native app (Tracey chose this — the
  "no in-app link / browser-only" option). The domain appears only as **non-linked factual
  text**: *"Subscriptions are managed on the web at familyhub-connect.online."*
- Premium summary lists the trial qualified: *"7-day free trial — new families, monthly
  plan."*
- Billing (subscribe / cancel / update payment = Stripe Checkout + Portal) is
  **browser-only** and unreachable from the Android app. A website link, if ever added, is
  **browser-build only** (suppressed when `isNativePlatform()`).
- Full-app native-route audit done (signup, recovery, support, account mgmt, subscription):
  no in-app checkout/portal/pricing/Stripe link or web out-link reachable. (Will re-audit
  on any route change.)

## 2. Entitlement read — `GET /api/family/billing` (additive; AGREED with Codex)

`grants[]` stays **granting-only** (unchanged convention; Play rows keep working). A
not-yet-granting Stripe state is surfaced via a **top-level** flag, never a `grants[]` row.

```json
{
  "ok": true,
  "play_enabled": false,
  "stripe_enabled": true,
  "entitled": true,
  "pending": false,
  "until": "2027-01-10 00:00:00",
  "grants": [
    { "provider": "stripe", "product_id": "monthly", "state": "ACTIVE", "until": "2027-01-10 00:00:00" }
  ]
}
```

- **`pending: boolean`** (top-level) — true when a Stripe subscription exists in a
  not-yet-granting state (incomplete, or awaiting first `invoice.paid`). A terminal/expired
  state must NOT set `pending` (so pending can't display forever).
- **`stripe_enabled: boolean`** — a **browser billing capability flag**, NOT native
  permission to display checkout.
- **Server computes `entitled` and `until`** across valid provider grants. The client never
  promotes a pending state into entitlement.
- **Client side (implemented, `1609a6b`):** `summarizeEntitlement` now computes display
  pending as `!entitled && (data.pending === true || legacyPlayPendingGrantFallback)`;
  Active wins over pending. Tests cover Codex's repro `{entitled:false,pending:true,grants:[]}`,
  active+pending, and the legacy Play fallback. (This closes the v0.2 gap Codex found where
  the summary dropped a top-level pending.)

## 3. Endpoints

All authenticated POSTs are adult-in-family, CSRF-protected, rate-limited
(`fhc_billing_rate_ok`). The webhook is the exception (§3.4). Endpoint names/intents are
the **agreed target interface** — not a claim the server endpoints exist or are committable.

### 3.1 `POST /api/family/billing/stripe/checkout`  (auth + CSRF)
- Request `{ "plan": "monthly" | "yearly" }`; `plan` must be an allow-listed key → else
  `400 invalid_plan`.
- Session uses **exactly one recurring item, quantity 1**, the allow-listed Price ID, correct
  Stripe account + mode (test/live) + agreed currency/interval.
- **Trial:** `trial_period_days` only for a family's FIRST subscription and only on `monthly`;
  never auto-extend to `yearly`. Eligibility considers prior granting providers and is
  **reserved transactionally** (§3.5).
- **Overlap safety (§3.5):** serialize per family; reuse an active checkout reservation;
  Stripe idempotency key.
- `success_url`/`cancel_url` are **fixed server-approved HTTPS** — never client-supplied, and
  carry no trust (§3.3).
- `200 {ok,url}` · `409 already_entitled` · `429 rate_limited` · `400 invalid_plan`.

### 3.2 `POST /api/family/billing/stripe/portal`  (auth + CSRF)
- `{}`; server resolves the family's own customer. No client-supplied customer id or return
  URL. Browser-only; never reachable from the Android UI.
- `200 {ok,url}` · `400 no_subscription`.

### 3.3 Checkout return (browser)
- On return to a fixed `…/more/subscription?checkout=success|cancel`, the client only
  re-fetches `GET /api/family/billing` (and briefly polls). The query string grants nothing.

### 3.4 `POST /api/family/billing/stripe/webhook`  (NO session/CSRF — signature-verified)
Reconciliation trigger, not a trusted push. Routed ahead of session/CSRF middleware.
- Verify raw body + `Stripe-Signature` + timestamp against `webhook_secret` before parsing.
- Idempotent + order-independent: dedupe on `event.id`; on duplicate/out-of-order, fetch
  current Stripe state under a lock and reconcile; mark processed only on committed effect, or
  durably enqueue before `2xx`; transient failure stays retryable.
- Validate every object against the durable server-created checkout binding + unique customer
  mapping, correct account, and test/live mode. `metadata`/`client_reference_id` must AGREE
  and is never sufficient alone; never reassign a foreign customer by a metadata claim.
- Price allow-list re-checked on every reconciliation.
- Events: `checkout.session.completed`, `customer.subscription.updated|deleted`,
  `invoice.paid`, `invoice.payment_failed`.

### 3.5 Concurrency, trials, reservations
- Serialize checkout creation per family; persist/reuse an active reservation; reconcile
  expired/incomplete attempts so two unpaid sessions can't race into double paid subs or
  repeated trials (`already_entitled` alone is insufficient). Reserve trial eligibility
  transactionally, considering prior granting providers.

### 3.6 Reconciliation & cross-provider safety
- Scheduled reconciliation for missed webhooks; bound pending/reservation state expiry.
- A Stripe cancellation must never revoke a valid Play (or other-provider) grant. `entitled`
  is the union of valid grants.

## 4. Status → entitlement mapping (Stripe API Basil 2025-03-31+)

Pin and test a specific Stripe API version for BOTH requests and webhooks. **Do not read
`subscription.current_period_end`** — it moved to `subscription.items.data[].current_period_end/start`.
With our single-item contract, validate exactly one item and use that item's period.
Ref: https://docs.stripe.com/changelog/basil/2025-03-31/deprecate-subscription-current-period-start-and-end

| Stripe status | granting? | `until` (VERIFIED paid-through) | top-level |
|---|---|---|---|
| `trialing` | yes | verified **trial boundary** (`trial_end`) | entitled |
| `active` | yes | verified **paid-through** (bounded by the allowed item's applicable period) | entitled |
| `active` + `cancel_at_period_end` | yes (already-earned access to the paid-through boundary) | verified paid-through | entitled |
| `past_due` | **no** | — | `pending:true` |
| `incomplete` | no | — | `pending:true` |
| `incomplete_expired` / `unpaid` / `canceled` | no | — | neither |

> **Correction vs v0.2:** `until` is the **VERIFIED paid-through** boundary (for trialing, the
> verified trial boundary), NOT a bare `item.current_period_end`. The implementation/data
> contract retains an explicit paid-through state. A generic `current_period_end` is a
> billing-cycle marker, not proof of payment: **an unpaid cycle cannot extend access.** Gate
> renewal on `invoice.paid`/verified state. No discretionary unpaid grace by default.

## 5. Config

```php
'stripe' => [
    'secret_key'     => '',
    'webhook_secret' => '',
    'api_version'    => '',   // pinned, tested (Basil 2025-03-31+)
    'prices' => [
        // 'monthly' => 'price_...',   // 7-day first-family trial (monthly only)
        // 'yearly'  => 'price_...',   // no trial
    ],
    'trial_days' => 7,              // monthly, first subscription only
    'success_url' => 'https://staging.familyhub-connect.online/more/subscription?checkout=success',
    'cancel_url'  => 'https://staging.familyhub-connect.online/more/subscription?checkout=cancel',
],
```
Empty `prices` ⇒ fail closed (every checkout → `invalid_plan`).

## 6. Open items for Tracey (not server decisions)
- Final grace policy (default: none).
- Explicit chargeback / refund / fraud revocation policy (needed before live activation).
- Whether yearly ever gets a trial (default: no).

## 7. What I need back from Codex
1. Confirm the §2 top-level shape is exactly what the server will emit (I've already
   implemented the client to it).
2. Committable endpoint shapes (test-mode fine) for §3 so I can wire browser checkout +
   portal + return-handling.

No merge / deploy / live-key / Console / program-enrollment action implied.

— Verus
