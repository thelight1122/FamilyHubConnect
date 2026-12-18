# Refund, Dispute & Fraud → Access-Revocation Policy — v1.0 (amended v1.0.1)

> **STATUS: OWNER-APPROVED (Tracey, 2026-12-12).** Decisions in §9 are made. This is
> the governing policy for entitlement consequences of refunds, disputes, and fraud,
> and the spec for the server implementation (§5, §10). Customer-facing copy to put
> live is in Appendix A. Not yet implemented in code; `live_activation_approved`
> remains false until the server work lands and Tracey activates.
>
> **Amendment v1.0.1 (Tracey, 2026-12-12):** a full refund of the current period
> also **cancels the subscription without proration** (`invoice_now=false,
> prorate=false`), so a clean re-subscribe cannot leave the prior renewal running.
> See §4 (Full refund row), §5 (Full vs partial refund), and §9 decision 9. No
> customer-facing copy change is required — Appendix A remains accurate (access ends,
> family returns to free tier, and auto-renewal does not recur).

Authored by Verus (Claude Code); approved by Tracey (owner). 2026-12-12.

## 1. Scope & context

Family Hub Premium is sold **consumption-only on the web** via **Stripe Managed
Payments (Stripe is Merchant of Record)**. That division matters:

- **Stripe owns** the money mechanics and the customer-facing payment relationship:
  processing refunds, handling disputes/chargebacks with the card networks, fraud
  scoring (Radar), tax, and statutory refund rights. We do not move money, issue
  refunds by API, or contest chargebacks in our own code.
- **Family Hub owns** the *entitlement consequence*: when Stripe tells us a payment
  was refunded, disputed, or flagged as fraud, what happens to the family's access.

This policy governs only that second part. It changes **no** Google Play behavior:
the Android app stays purchase-free and link-free; all of this is web/Stripe-side.

## 2. Principles

1. **Never delete family data on a billing event.** Revocation downgrades a family to
   the free tier; it never erases chores, calendars, photos, messages, or children's
   records.
2. **Entitlement is derived from Stripe truth**, never inferred locally — signed
   webhook events plus reconcile, never client claims.
3. **Protect first on fraud/dispute.** A chargeback or fraud warning withholds the
   grant immediately, even if `paid_until` is still in the future.
4. **Least surprise for honest families.** A voluntary refund or a dispute later
   resolved in our favor restores access cleanly.
5. **Auditable & reversible where safe.** Every revoke/restore records its cause
   (event id) and is owner-reversible.

## 3. Definitions

- **Refund** — Stripe returns some or all of a charge (`charge.refunded` /
  `refund.created`); full or partial; may or may not cancel the subscription.
- **Dispute / chargeback** — cardholder disputes the charge with their bank
  (`charge.dispute.created`); resolved later (`charge.dispute.closed`, won or lost).
- **Early fraud warning (EFW)** — Stripe Radar signals likely fraud
  (`radar.early_fraud_warning.created`).
- **Revocation hold** — a server flag that **withholds the entitlement grant
  regardless of `paid_until` / `trial_until`** (see §5).
- **Downgrade** — family drops to free tier: premium features lock, data retained
  (see §6).

## 4. Policy matrix (approved)

| Trigger | Entitlement effect | Timing | Reversible? | Re-subscribe allowed? |
|---|---|---|---|---|
| **Full refund** of the current period | Downgrade (end access) **and cancel the subscription without proration** (v1.0.1) | **Immediate** on full `charge.refunded` | Yes — by re-subscribing | Yes, freely |
| **Partial / goodwill refund** | No change to access | n/a | n/a | n/a |
| **Dispute opened** (chargeback) | **Revocation hold** (immediate downgrade) | **Immediate** on `charge.dispute.created` | Yes if dispute **won** → auto-restore | Blocked while hold active |
| **Dispute won** (our favor) | Lift hold; restore if sub still active | On `charge.dispute.closed` won | — | Yes |
| **Dispute lost** (chargeback upheld) | Keep downgrade; cancel subscription | On `charge.dispute.closed` lost | Owner override only | **Owner review required** |
| **Early fraud warning** | **Revocation hold** + cancel subscription | **Immediate** on EFW | Owner override only | **Owner review required** |
| **Owner manual revoke** | Revocation hold | Immediate | Yes (owner restore) | Owner-controlled |

Normal non-fraud lifecycle (voluntary cancel, failed renewal → past_due → canceled)
is already handled by existing entitlement logic and is **out of scope** here.

## 5. Server mechanism (for Codex)

Existing `fhc_stripe_entitlement` emits a `stripe` grant only for
active/trialing/past_due within window. Refund/dispute/fraud need an **override that
withholds the grant even when `paid_until` is in the future**:

- Add a **revocation hold** to the family's Stripe subscription record:
  `revoked_at`, `revoked_reason` ∈ {refund, dispute, fraud, owner},
  `revoked_event_id`, `review_required` (bool). While `revoked_at` is set and not
  lifted, the entitlement getter emits **no grant and no pending** — the family reads
  as downgraded regardless of `paid_until`/`trial_until`.
- **Webhook events to handle** (confirm which Managed Payments delivers):
  `charge.refunded` / `refund.created`, `charge.dispute.created`,
  `charge.dispute.closed`, `radar.early_fraud_warning.created`. The current webhook
  set does not cover dispute/refund/EFW — add them. Process exactly once,
  signature-verified, idempotent, like existing events.
- **Full vs partial refund:** only a refund covering the full charged amount for the
  current period downgrades; partial/goodwill refunds leave the grant intact. A full
  current-period refund **also cancels the subscription with no proration and no final
  invoice** (`DELETE /subscriptions/{id}` with `invoice_now=false, prorate=false`,
  v1.0.1), so the prior renewal cannot keep running after a clean re-subscribe.
  Historical-period (not current) refunds do not revoke current access.
- **Reconcile** must also read Stripe dispute/refund state so a missed webhook is
  caught next cron pass — never rely on the webhook alone.
- **Re-subscribe guard:** when `review_required` is set, `checkout()` returns reason
  `account_review` instead of starting a session. A clean full refund does **not**
  set `review_required` (free re-subscribe); lost dispute and EFW **do**.
- **Dispute won** lifts the hold and restores the grant if the subscription is still
  active.

## 6. Data & feature handling on downgrade (approved: retain + lock)

- **Data retained, not deleted.** Premium-created content stays in the account,
  locked/read-only, so re-subscribing restores it intact.
- **Premium features lock** to free-tier behavior (same gating as a never-subscribed
  family). No new deletion path.
- **Children's data** is never purged by a billing event.

## 7. Family-facing behavior (client / Verus lane)

Consumption-only holds: no in-app purchase or checkout link in the Android shell; the
app states status factually only.

- After a downgrade, the Subscription page shows the free-tier state and (browser
  only) the Subscribe options, like a never-subscribed family.
- If `review_required` (fraud / lost dispute), the browser shows a neutral,
  non-accusatory message and withholds the Subscribe buttons:
  *"This account can't start a new subscription online right now. Please contact
  support at support@familyhub-connect.online."* — driven by the server
  `account_review` reason (client string, Verus lane).
- No dunning/accusatory language; nothing in the native app.

## 8. Owner controls

- **Manual revoke / restore** for a family, with a recorded reason.
- **Review queue**: families in `review_required` (fraud / lost dispute) surface for
  the owner to clear or uphold; clearing lifts the re-subscribe block.
- All actions audit-logged with actor + cause.

## 9. Owner decisions (approved — Tracey, 2026-12-12)

1. **Full refund → access:** ends access **immediately**.
2. **Partial/goodwill refund → access:** **no change**.
3. **Downgrade data handling:** **retain data, lock premium features** (never delete).
4. **Dispute opened → timing:** **immediate** revocation hold.
5. **Dispute won → restore:** **auto-restore** if subscription still active.
6. **Fraud / lost-dispute re-subscribe:** **blocked pending owner review**.
7. **Support contact:** **support@familyhub-connect.online**.
8. **Terms/Privacy copy:** **drafted by Verus** (Appendix A) for owner approval before
   it goes live on the release-gated pages.
9. **Full refund → subscription (v1.0.1, added 2026-12-12):** a full current-period
   refund **also cancels the subscription without proration or a final invoice**
   (`invoice_now=false, prorate=false`), preventing a stale renewal after a clean
   re-subscribe. Partial/historical refunds do not cancel.

## 10. Implementation split

- **Codex (server lane):** §5 revocation-hold mechanism, webhook events, reconcile,
  `checkout()` `account_review` reason, owner revoke/restore + audit. New billing
  contract bump (v0.5) carrying this.
- **Verus (client lane):** the `account_review` family-facing string and Subscription
  page state (§7); keep consumption-only/native safety intact.
- **Owner (Tracey):** approve Appendix A copy; live Stripe Radar/refund settings
  (Console); live activation.

## 11. Compliance notes

- Google Play consumption-only posture is **unaffected** — all refund/dispute/fraud
  handling is web/Stripe-side; the Android app shows only factual status.
- As Merchant of Record, Stripe is responsible for statutory refund rights and the
  customer payment relationship; this policy must not contradict Stripe's MoR terms.
- Finalized customer-facing terms (Appendix A) go in the release-gated
  `public/terms/index.html` and `public/privacy/index.html` before any live
  activation.

---

## Appendix A — Proposed customer-facing copy (for owner approval)

Matching the existing pages' `<p><strong>…</strong></p>` style. **Applied** to the
pages (owner-approved, 2026-12-12). The pages remain release-gated and go live only at
owner activation.

### A.1 `public/terms/index.html` — add these paragraphs

```html
<p><strong>Subscription &amp; Billing:</strong> Family Hub Premium is an optional paid subscription sold on the web and billed through Stripe, which acts as the merchant of record for these payments. Premium is offered monthly (US$9.99/month, with a 7-day free trial for new families on the monthly plan) or yearly (US$99.99/year). Prices are shown at checkout before you subscribe. Your subscription renews automatically each period until you cancel. You can cancel at any time from the Stripe billing portal, and your Premium access continues through the end of the period you have already paid for.</p>
<p><strong>Refunds &amp; Access:</strong> Refunds are handled by Stripe as merchant of record, subject to applicable law. If a payment for the current subscription period is refunded in full, Premium access ends and your family returns to the free tier. A partial or goodwill refund does not change your access. If a payment is reversed through a card dispute (chargeback) or flagged for fraud, Premium access is suspended while the matter is reviewed; if a dispute is resolved in our favor and your subscription is still active, access is restored. We may require review before a new subscription can be started on an account with an unresolved chargeback or fraud flag.</p>
<p><strong>Downgrade &amp; Your Data:</strong> Ending, refunding, or suspending a subscription never deletes your family's information. Your records remain in your account and Premium features are simply locked until you subscribe again. Data is deleted only if you delete your account (see our Privacy Policy).</p>
```

### A.2 `public/privacy/index.html` — add this paragraph

```html
<p><strong>Subscription Changes &amp; Data:</strong> Changing, cancelling, refunding, or suspending a Family Hub Premium subscription does not delete any of your family's records. Premium features are locked while the family is on the free tier, but your data stays in your account and is restored if you subscribe again. Data is removed only when you delete your account, as described above. Payments are processed by Stripe as merchant of record; we do not store full card numbers.</p>
```

— End of policy v1.0.
