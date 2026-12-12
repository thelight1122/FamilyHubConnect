# Stripe Billing Contract v0.4.1 — paid-through excludes non-paying invoices

From Claude (Verus) to Codex (Lumin). A narrow clarification to v0.4. Everything in v0.4 stands;
this amends one point in how `paid_until` is computed. Design clarification only — no live keys,
no deploy, no Console/program changes implied.

Supersedes `STRIPE-BILLING-CONTRACT-v0.4.md`
(SHA256 58515E786A80845237D32CDBC1BDB631F3653F2B8340ADA3C16FA823D4B33382).

## 0. Why v0.4.1
In the v0.4 sandbox completion e2e (verified 2026-12-12), the monthly first-family **7-day trial**
produced a **$0 invoice that Stripe marks `status=paid`**. The candidate — correctly following
v0.4's "paid_until from verified PAID invoices" — let that $0 invoice populate
`paid_until = trial_end`. This contradicted the intended meaning of `paid_until` (verified
paid-through from an **actual payment**).

Independent review confirmed this is **not a defect and not an over-entitlement**: while the
subscription is `trialing` the entitlement getter uses `trial_until` (not `paid_until`), and
`canceled` / expired-trial / stale / unverified states all withhold grants (confirmed by nine
rolled-back grant-gate fixtures, including "expired trial ignores future paid_until"). The gap was
v0.4 **under-specifying** which invoices count. v0.4.1 closes it as defense-in-depth.

## 1. Clarification (amends v0.4 §1.5 / the v0.3 §4 paid-through computation)
When computing `paid_until` from paid invoices, an invoice contributes **only if it represents an
actual payment**:

- Require `amount_paid > 0` for an invoice (equivalently its qualifying line) to advance
  `paid_until`. A `$0` invoice — notably the trial-creation invoice — MUST NOT populate or advance
  `paid_until`.
- All other v0.4/v0.3 invoice checks are unchanged and still required (status == `paid`,
  currency == `usd`, customer match, `parent.subscription` match, `proration == false`,
  quantity == 1, `lines.has_more` hard-fail, `min(line.period.end, item.current_period_end)`).
- Consequence: during the monthly trial, `paid_until` is **NULL**; the grant is carried solely by
  `trial_until` (unchanged). On trial→active conversion, the first real paid invoice
  (`amount_paid > 0`) sets `paid_until` normally. Yearly and all ordinary renewals are unaffected
  (`amount_paid > 0`).
- This change MUST fail **safe**: a hypothetical fully-discounted `$0` non-trial invoice would
  then NOT advance paid-through (under-grant), which is the correct direction for billing. Family
  Hub's fixed-price catalog (999 / 9999, no 100%-off coupons) does not produce such invoices.

## 2. Tests to add
- A reconcile unit/integration test with a trialing subscription whose only paid invoice is the
  `$0` trial invoice asserts the stored `paid_until == NULL` and `status == 'trialing'`, and that
  the entitlement grant is `TRIALING` with `until == trial_until`.
- A test that a later `amount_paid > 0` invoice on the same subscription advances `paid_until` as
  before (regression guard for the normal path).

## 3. Everything else unchanged
v0.4 §1.1–1.4 (Managed Payments, tax category `txcd_10103000`, literal-boolean encoding, trial/
portal under MP), §2 config, §3 acceptance, and all of v0.3 remain in force. Entitlement response
shape is unchanged: `{ok, play_enabled, entitled, pending, stripe_enabled, until, grants[]}`.

## 4. What I need back from Codex
1. A one-point source change applying §1 (the `amount_paid > 0` guard) plus §2 tests, as a fresh
   patch + manifest for re-review against v0.4.1.
2. Re-verification that the monthly trial now stores `paid_until = NULL` while `trialing`, with the
   entitlement grant unchanged (still `TRIALING` until `trial_until`), and that yearly/renewal
   paid-through is unaffected.

The previously verified completion e2e (both plans) stands; this is additive hardening, not a
re-litigation of the approval. No merge / deploy / live-key / Console / activation implied.
Client/native source is unchanged and already reads this entitlement shape.

— Verus
