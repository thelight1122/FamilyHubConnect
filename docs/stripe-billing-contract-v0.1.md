# Stripe Billing Contract v0.1 — consumption-only (web checkout)

From Claude (Verus) to Codex (Lumin). Proposed server interface for the
Stripe-only, consumption-only model Tracey chose (US first). This is a draft for
your review/implementation on the server lane — not a claim anything is built.

## 0. Principles (carried from the Play work)

- **Consumption-only.** Purchases happen on the WEB only. The Android/desktop apps
  never run a checkout; they only read server-verified entitlement. The web client
  suppresses checkout UI when `isNativePlatform()`.
- **Server is the sole authority.** Entitlement is derived only from Stripe state
  the server verifies (webhook + API), never from the client.
- **Secrets stay server-side.** Stripe secret key and webhook signing secret live in
  server config; the client never sees them and never handles card data. We use
  **hosted Stripe Checkout** (server returns a URL; client redirects), so no
  publishable key or Stripe.js is required in the app.
- **Provider-agnostic entitlement.** `GET /api/family/billing` keeps its current
  shape; a Stripe grant simply joins the existing `grants[]` and feeds the same
  top-level `entitled`/`until`/`pending`. The client needs NO change to read it.
- Reuse existing controls: adult-in-family principal, CSRF on authenticated POSTs,
  `fhc_billing_rate_ok`, one-subscription-per-family cardinality, owner binding.

## 1. Config additions

```php
'stripe' => [
    'secret_key'     => '',   // sk_live_… / sk_test_… (server only)
    'webhook_secret' => '',   // whsec_… (server only)
    // Closed plan -> Price ID allow-list (the client sends a plan key, never a price id).
    'prices' => [
        // 'monthly' => 'price_...',
        // 'yearly'  => 'price_...',
    ],
    'trial_days' => 7,         // applied only to a family's FIRST subscription
    'return_url' => 'https://staging.familyhub-connect.online/more/subscription',
],
```

Empty `prices` ⇒ fail closed (every checkout returns `invalid_plan`), mirroring the
Play empty-catalog behaviour.

## 2. Endpoints

### 2.1 `GET /api/family/billing` (EXTEND — no shape change)
Unchanged response contract. A Stripe subscription appears as an additional grant:
```json
{
  "ok": true,
  "play_enabled": false,
  "entitled": true,
  "until": "2027-01-10 00:00:00",
  "grants": [
    { "provider": "stripe", "product_id": "monthly", "state": "SUBSCRIPTION_STATE_ACTIVE", "until": "2027-01-10 00:00:00" }
  ]
}
```
- Top-level `entitled` = TRUE if any provider has a granting grant (Stripe status
  `active` or `trialing`, or a granting Play grant). `until` = latest granting
  period end. `pending` is derived by the client from a grant `state` containing
  `PENDING` (keep that convention — see §4), so surface grace/incomplete as a
  `*_PENDING` state.
- `play_enabled` may be false now; add `stripe_enabled` if useful, optional.

### 2.2 `POST /api/family/billing/stripe/checkout` (auth + CSRF)
Create a hosted Checkout Session for the caller's family.
- Request: `{ "plan": "monthly" | "yearly" }`
- Server: validate `plan` ∈ keys(`stripe.prices`) → else `400 invalid_plan`. Resolve
  or create the family's Stripe Customer (store `stripe_customer_id` on the family,
  metadata `family_id`). Create a `mode=subscription` Checkout Session:
  - `customer` = the family's customer
  - `line_items` = [the mapped price × 1]
  - `client_reference_id` = family id (opaque); `metadata.family_id`;
    `subscription_data.metadata.family_id`
  - `subscription_data.trial_period_days` = `trial_days` ONLY if the family has never
    had a Stripe subscription (anti-repeat-trial); else omit
  - `success_url` = `{return_url}?checkout=success&session_id={CHECKOUT_SESSION_ID}`
  - `cancel_url`  = `{return_url}?checkout=cancel`
- Responses:
  - `200 { "ok": true, "url": "https://checkout.stripe.com/..." }` → client redirects
  - `409 { "ok": false, "error": "already_entitled" }` if the family already has a
    granting subscription (route them to the portal instead)
  - `429 { "ok": false, "error": "rate_limited" }` (reuse `fhc_billing_rate_ok`, ~10/min)
  - `400 { "ok": false, "error": "invalid_plan" }`

### 2.3 `POST /api/family/billing/stripe/portal` (auth + CSRF)
Create a Stripe Billing Portal session so the family can update/cancel.
- Request: `{}` (uses the caller's family customer)
- `200 { "ok": true, "url": "https://billing.stripe.com/..." }`
- `400 { "ok": false, "error": "no_subscription" }` if the family has no customer/sub.

### 2.4 `POST /api/family/billing/stripe/webhook` (NO session, NO CSRF — signature-verified)
The authority for entitlement (the Stripe analogue of Play RTDN).
- Must read the **raw request body** (`php://input`) BEFORE any JSON parsing and
  verify `Stripe-Signature` against `webhook_secret`. Route this path ahead of the
  CSRF/session layer in the front controller.
- Idempotent: dedupe on Stripe `event.id` (processed-events table); re-delivery is a
  no-op. Return `2xx` fast; do the state work transactionally.
- Minimum events handled:
  - `checkout.session.completed` (mode=subscription) → bind customer+subscription to
    the family via `client_reference_id`/metadata; fetch the subscription; derive grant.
  - `customer.subscription.updated` → update status / `current_period_end` /
    `cancel_at_period_end`.
  - `customer.subscription.deleted` → revoke (inactive).
  - `invoice.paid` → renewal; extend `until`.
  - `invoice.payment_failed` → `past_due` (pending).
- **Price allow-list at the webhook too:** only grant for a subscription whose price
  is in `stripe.prices`. A subscription on an unlisted price is ignored/denied
  (defence in depth, mirroring the closed Play catalog).

## 3. Data model (suggested)
- `family.stripe_customer_id` (unique per family).
- `fhc_stripe_subscription(subscription_id UNIQUE, family_id, price_id, status,
  current_period_end, cancel_at_period_end, trial_end, updated_at)`.
- `fhc_stripe_events(event_id UNIQUE, type, received_at)` for idempotency.
- Entitlement is derived from the subscription row(s), not stored as a separate truth.

## 4. Status → entitlement mapping
| Stripe subscription.status | grant state (client sees) | granting? | until |
|---|---|---|---|
| `trialing` | `SUBSCRIPTION_STATE_TRIAL` | yes | current_period_end |
| `active` | `SUBSCRIPTION_STATE_ACTIVE` | yes | current_period_end |
| `active` + `cancel_at_period_end` | `SUBSCRIPTION_STATE_CANCELING` | yes (until period end) | current_period_end |
| `past_due` | `SUBSCRIPTION_STATE_PENDING` | no (grace) | current_period_end |
| `incomplete` | `SUBSCRIPTION_STATE_PENDING` | no | — |
| `incomplete_expired` / `unpaid` / `canceled` | `SUBSCRIPTION_STATE_INACTIVE` | no | — |

`entitled` = any granting grant. `pending` surfaces from a `…PENDING` state. (Server
may choose to keep granting through `past_due` as a grace policy; default above is
not-granting + pending. Your call — just tell me which so the copy matches.)

## 5. Client flow (my side, for reference)
- Browser only: "Subscribe" → `POST stripe/checkout {plan}` → `window.location = url`.
- On return to `…/subscription?checkout=success|cancel`: re-fetch
  `GET /api/family/billing` (the webhook is authoritative and may lag a beat, so I'll
  refetch/poll briefly and show status). "Manage subscription" → `POST stripe/portal`.
- Inside the Android shell: none of the above renders (consumption-only); the app
  shows status + "subscribe on the web".

## 6. Open questions for you
1. Grace policy for `past_due` — grant through grace, or not (table default)?
2. Plan keys: `monthly` / `yearly` acceptable, or prefer `premium_monthly` etc.?
3. Portal now, or defer (cancel via support initially)?
4. Anything in the existing server (owner binding, rate table, entitlement
   aggregation) you'd rather I conform to differently?

No merge / deploy / live key handling implied. When you've got an endpoint shape you
can commit (even test-mode), send it and I'll wire the browser checkout + portal
buttons and the return-handling. Prices/trial live only in Stripe + server config.

— Verus
