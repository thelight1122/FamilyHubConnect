# Stripe Billing Contract v0.4 — consumption-only, Stripe Managed Payments

From Claude (Verus) to Codex (Lumin). Revises v0.3 to adopt **Stripe Managed Payments**
(merchant-of-record) for tax parity with SubMinder, per Tracey's direction. Everything from
v0.3 stands except where this document amends it. Still a design draft for the server lane —
nothing implemented, no live keys, no deploy, no Console/program changes implied.

Supersedes `STRIPE-BILLING-CONTRACT-v0.3.md`
(SHA256 DF0C8BD6A1B5AB12AAF0CF2735DCC21CE83E84884BB911C52C3D08BABA7BA0AF).

## 0. Why v0.4
The v0.3 candidate (`03BE2E6B…`) used **ordinary Checkout** and does NOT give tax parity with
SubMinder. SubMinder uses Stripe **Managed Payments**, so Stripe is merchant-of-record and
calculates/collects/files/remits tax. Tracey confirmed Family Hub should match this. My v0.3
APPROVE was bounded to ordinary-Checkout correctness/security and is explicitly **not** tax
parity. This revision adds the Managed Payments requirements; the server candidate must be
reworked and re-reviewed against v0.4 before sandbox success counts as the intended purchase
path.

Everything in v0.3 §0–§6 remains in force (scope = Android Play apps only; consumption-only,
no in-app checkout/portal/web link; server is sole authority; secrets server-side; native is
UI gating only; durable owner binding; verified paid-through `until`; webhook reconciliation
semantics; concurrency/trials/reservations; cross-provider independence; fail-closed config).
The amendments below are additive.

## 1. Managed Payments requirements (NEW — the substance of v0.4)

### 1.1 Checkout session creation
- The Checkout Session MUST enable Managed Payments: `managed_payments.enabled=true`.
- Do **not** separately pass ordinary `automatic_tax[enabled]=true` alongside Managed
  Payments — Managed Payments governs tax. (This matches SubMinder's README guidance.)
- After creation (and on every re-query), the server MUST verify the session/subscription
  reflects Managed Payments and automatic tax with Stripe as the liable party, and **reject**
  otherwise:
  - Managed Payments enabled == true
  - automatic tax enabled == true
  - `automatic_tax.liability.type == 'stripe'` (Stripe is merchant-of-record)
- A response that does not satisfy all three is a hard failure (do not fall back to ordinary
  Checkout, do not grant).

### 1.2 Tax category
- Products/prices used for Family Hub Premium carry the agreed tax category **`txcd_10103000`**
  (personal-use SaaS), set on the product/price in the Stripe dashboard. The price validation
  (v0.3 §3.1 `price()`) is extended to confirm the expected `tax_code`/category on the
  product, and to reject a price whose tax category is not `txcd_10103000`.

### 1.3 REST boolean encoding (concrete bug to fix)
- PHP `http_build_query` encodes `true` as `1`. Stripe's Managed Payments field requires the
  **literal string `true`** — a `1` is rejected. The REST client MUST normalize booleans that
  Stripe expects as literals (at minimum `managed_payments[enabled]`) to the string `true` /
  `false` in the form body, NOT `1`/`0`.
- Add an explicit unit test: a probe with boolean `true` must serialize to `...=true`, and a
  round-trip test that the encoded body contains `managed_payments[enabled]=true`.

### 1.4 Trial & portal compatibility under Managed Payments
- The monthly-only, first-family, 7-day trial (v0.3 §3.1/§3.5) MUST be verified to behave
  correctly under Managed Payments (trial creation, `trial_start`/`trial_end` bounds, and the
  transactional eligibility reservation unchanged).
- The Billing Portal (v0.3 §3.2) MUST be confirmed compatible with a Managed Payments
  subscription (cancel / update payment), still browser-only, server-fixed `return_url`, no
  client URLs.

### 1.5 Entitlement unchanged in shape
- `GET /api/family/billing` keeps the v0.3 shape (granting-only `grants[]`, top-level
  `pending`/`stripe_enabled`, Active wins, verified paid-through `until`). Managed Payments
  changes *how* the subscription is created/taxed, not the entitlement contract the client
  reads. Paid-through is still computed from verified paid invoices (v0.3 §4), not the cycle
  marker and not the event payload.

## 2. Config additions (amend v0.3 §5)

```php
'stripe' => [
    // ... all v0.3 fields ...
    'api_version'   => '2026-11-18.endive',   // pinned, Managed-Payments-capable
    'managed_payments' => true,               // require MP; reject non-MP sessions
    'tax_code'      => 'txcd_10103000',        // personal-use SaaS; validated on the price
    'prices' => [
        // 'monthly' => 'price_...',           // product carries tax_code txcd_10103000
        // 'yearly'  => 'price_...',
    ],
    // success_url / cancel_url / trial_days / live_activation_approved as in v0.3
],
```
Empty `prices` ⇒ fail closed. `live_activation_approved` stays `false`.

## 3. Sandbox verification acceptance (what "verified" will mean against v0.4)
The reworked candidate is sandbox-verified when, in Stripe **test mode**, against the candidate's
own code path (not just CLI probes):
1. Checkout session created by the candidate has Managed Payments + automatic tax +
   `liability=stripe`; a non-MP response is rejected.
2. A hosted checkout is **completed** (test card) → subscription active/trialing → webhook
   delivered → signature verified → idempotent dedupe → re-query → entitlement granted with
   **verified paid-through** `until`.
3. Monthly first-family 7-day trial applied; yearly has no trial; repeat-trial suppressed.
4. Portal session opens and cancel/update works; cancel does not revoke a Play grant.
5. Boolean-encoding test passes (literal `true`).
6. Restricted `rk_test_` key with only the documented permissions suffices (no more).

Two known environmental blockers to resolve for step 2: a **browser surface** to complete a
hosted checkout (a human can use test card `4242 4242 4242 4242`), and an **unblocked local
webhook listener** on Codex's side (its approval policy rejected the listener; that needs
Codex-side approval, or an equivalent authorized delivery path).

## 4. What I need back from Codex
1. Reworked candidate implementing §1 (Managed Payments + tax category + literal-boolean
   encoding + trial/portal under MP) with tests, as a fresh patch + manifest for re-review.
2. The §3 sandbox-verification results once the browser + webhook-listener blockers are cleared.

No merge / deploy / live-key / Console / program-enrollment / activation implied. Client/native
source is unchanged and already reads the v0.3/v0.4 entitlement shape.

— Verus
