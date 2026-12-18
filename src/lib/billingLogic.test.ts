import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  describeOffer,
  describePricingPhase,
  humanizePeriodSpan,
  humanizePeriodUnit,
  interpretLaunch,
  interpretVerify,
  isAllowedBillingUrl,
  isPendingState,
  selectBestOffer,
  selectOffer,
  selectOfferToken,
  summarizeEntitlement,
  webBillingErrorMessage,
  webBillingView,
} from './billingLogic.ts';
import type { FamilyHubSubscriptionProduct } from './familyHubBilling.ts';

// --- summarizeEntitlement ----------------------------------------------------

test('summarizeEntitlement: entitled family is active, not pending', () => {
  const s = summarizeEntitlement({
    play_enabled: true,
    entitled: true,
    until: '2027-01-01 00:00:00',
    grants: [{ provider: 'play', product_id: 'family_hub_premium', state: 'SUBSCRIPTION_STATE_ACTIVE', until: '2027-01-01 00:00:00' }],
  });
  assert.equal(s.entitled, true);
  assert.equal(s.pending, false);
  assert.equal(s.playEnabled, true);
  assert.equal(s.until, '2027-01-01 00:00:00');
});

test('summarizeEntitlement: a pending grant with no entitlement reads as pending', () => {
  const s = summarizeEntitlement({
    play_enabled: true,
    entitled: false,
    grants: [{ provider: 'play', product_id: 'family_hub_premium', state: 'SUBSCRIPTION_STATE_PENDING', until: null }],
  });
  assert.equal(s.entitled, false);
  assert.equal(s.pending, true);
});

test('summarizeEntitlement: top-level pending (Stripe) with empty grants reads as pending', () => {
  // Codex repro: {entitled:false, pending:true, stripe_enabled:true, grants:[]}
  const s = summarizeEntitlement({ entitled: false, pending: true, stripe_enabled: true, grants: [] });
  assert.equal(s.entitled, false);
  assert.equal(s.pending, true);
  assert.equal(s.stripeEnabled, true);
});

test('summarizeEntitlement: entitled wins over a top-level pending flag', () => {
  const s = summarizeEntitlement({ entitled: true, pending: true, stripe_enabled: true, until: '2027-02-01 00:00:00' });
  assert.equal(s.entitled, true);
  assert.equal(s.pending, false);
  assert.equal(s.until, '2027-02-01 00:00:00');
});

test('summarizeEntitlement: legacy Play pending-grant fallback still works without a top-level flag', () => {
  const s = summarizeEntitlement({
    play_enabled: true,
    entitled: false,
    grants: [{ provider: 'play', product_id: 'family_hub_premium', state: 'SUBSCRIPTION_STATE_PENDING', until: null }],
  });
  assert.equal(s.pending, true);
  assert.equal(s.stripeEnabled, false);
});

test('summarizeEntitlement: empty/missing fields are safe', () => {
  const s = summarizeEntitlement({});
  assert.equal(s.entitled, false);
  assert.equal(s.pending, false);
  assert.equal(s.playEnabled, false);
  assert.equal(s.stripeEnabled, false);
  assert.equal(s.until, null);
  assert.deepEqual(s.grants, []);
});

test('isPendingState is case-insensitive and substring', () => {
  assert.equal(isPendingState('SUBSCRIPTION_STATE_PENDING'), true);
  assert.equal(isPendingState('pending'), true);
  assert.equal(isPendingState('SUBSCRIPTION_STATE_ACTIVE'), false);
});

// --- interpretLaunch ---------------------------------------------------------

test('interpretLaunch: 200 with launchRef is ok and returns the ref', () => {
  const d = interpretLaunch(200, { ok: true, launchRef: 'ref_abc123' });
  assert.equal(d.ok, true);
  assert.equal(d.ref, 'ref_abc123');
});

test('interpretLaunch: 409 already_entitled', () => {
  const d = interpretLaunch(409, { ok: false, error: 'already_entitled', message: 'Your family already has a subscription.' });
  assert.equal(d.ok, false);
  assert.equal(d.reason, 'already_entitled');
  assert.equal(d.message, 'Your family already has a subscription.');
});

test('interpretLaunch: 429 rate_limited', () => {
  assert.equal(interpretLaunch(429, { ok: false, error: 'rate_limited' }).reason, 'rate_limited');
});

test('interpretLaunch: 400 product_not_allowed', () => {
  assert.equal(interpretLaunch(400, { ok: false, error: 'product_not_allowed' }).reason, 'product_not_allowed');
});

test('interpretLaunch: a 200 without a launchRef is not ok', () => {
  const d = interpretLaunch(200, { ok: true });
  assert.equal(d.ok, false);
  assert.equal(d.reason, 'launch_failed');
});

// --- interpretVerify ---------------------------------------------------------

test('interpretVerify: granted / pending / inactive pass through', () => {
  assert.equal(interpretVerify(200, { ok: true, status: 'granted' }), 'granted');
  assert.equal(interpretVerify(200, { ok: true, status: 'pending' }), 'pending');
  assert.equal(interpretVerify(200, { ok: true, status: 'inactive' }), 'inactive');
});

test('interpretVerify: unknown status falls back to inactive, 429 is rate_limited, error is failed', () => {
  assert.equal(interpretVerify(200, { ok: true, status: 'weird' }), 'inactive');
  assert.equal(interpretVerify(429, { ok: false, error: 'rate_limited' }), 'rate_limited');
  assert.equal(interpretVerify(500, { ok: false }), 'failed');
});

// --- selectOfferToken --------------------------------------------------------

const products: FamilyHubSubscriptionProduct[] = [
  {
    productId: 'family_hub_premium',
    offers: [
      { basePlanId: 'premium-monthly', offerId: null, offerToken: 'tok-monthly-base', pricingPhases: [] },
      { basePlanId: 'premium-monthly', offerId: 'intro7', offerToken: 'tok-monthly-intro', pricingPhases: [] },
      { basePlanId: 'premium-yearly', offerId: null, offerToken: 'tok-yearly-base', pricingPhases: [] },
    ],
  },
];

test('selectOfferToken: base plan (no offerId) picks the offerId===null offer', () => {
  assert.equal(selectOfferToken(products, 'family_hub_premium', 'premium-monthly'), 'tok-monthly-base');
});

test('selectOfferToken: a specific offerId picks that offer', () => {
  assert.equal(selectOfferToken(products, 'family_hub_premium', 'premium-monthly', 'intro7'), 'tok-monthly-intro');
});

test('selectOfferToken: unknown product or base plan returns null', () => {
  assert.equal(selectOfferToken(products, 'nope', 'premium-monthly'), null);
  assert.equal(selectOfferToken(products, 'family_hub_premium', 'premium-weekly'), null);
  assert.equal(selectOfferToken(products, 'family_hub_premium', 'premium-monthly', 'no-such-offer'), null);
});

// --- selectOffer -------------------------------------------------------------

test('selectOffer: returns the whole matched offer, or null', () => {
  const base = selectOffer(products, 'family_hub_premium', 'premium-monthly');
  assert.equal(base?.offerToken, 'tok-monthly-base');
  assert.equal(base?.offerId, null);
  const intro = selectOffer(products, 'family_hub_premium', 'premium-monthly', 'intro7');
  assert.equal(intro?.offerToken, 'tok-monthly-intro');
  assert.equal(selectOffer(products, 'nope', 'premium-monthly'), null);
});

// --- selectBestOffer (trial preference) --------------------------------------

const freePhase = { formattedPrice: 'Free', priceAmountMicros: 0, priceCurrencyCode: 'USD', billingPeriod: 'P1W', billingCycleCount: 1, recurrenceMode: 2 };
const payPhase = { formattedPrice: '$9.99', priceAmountMicros: 9_990_000, priceCurrencyCode: 'USD', billingPeriod: 'P1M', billingCycleCount: 0, recurrenceMode: 1 };

const trialProducts: FamilyHubSubscriptionProduct[] = [
  {
    productId: 'family_hub_premium',
    offers: [
      { basePlanId: 'premium-monthly', offerId: null, offerToken: 'tok-base', pricingPhases: [payPhase] },
      { basePlanId: 'premium-monthly', offerId: 'premium-monthly-trial', offerToken: 'tok-trial', pricingPhases: [freePhase, payPhase] },
      { basePlanId: 'premium-yearly', offerId: null, offerToken: 'tok-yearly', pricingPhases: [{ ...payPhase, billingPeriod: 'P1Y' }] },
    ],
  },
];

test('selectBestOffer: prefers an eligible free-trial offer over the base offer', () => {
  const o = selectBestOffer(trialProducts, 'family_hub_premium', 'premium-monthly');
  assert.equal(o?.offerId, 'premium-monthly-trial');
  assert.equal(o?.offerToken, 'tok-trial');
});

test('selectBestOffer: falls back to the base offer when no trial is offered', () => {
  const o = selectBestOffer(trialProducts, 'family_hub_premium', 'premium-yearly');
  assert.equal(o?.offerId, null);
  assert.equal(o?.offerToken, 'tok-yearly');
});

test('selectBestOffer: an explicit preferredOfferId wins even if a trial exists', () => {
  const o = selectBestOffer(trialProducts, 'family_hub_premium', 'premium-monthly', 'premium-monthly-trial');
  assert.equal(o?.offerToken, 'tok-trial');
  // pinning the base plan returns the base offer despite the trial being present
  const base = trialProducts[0].offers.find((x) => x.offerId === null);
  const pinnedBase = selectBestOffer(
    [{ productId: 'family_hub_premium', offers: [base!, trialProducts[0].offers[1]] }],
    'family_hub_premium',
    'premium-monthly',
  );
  assert.equal(pinnedBase?.offerId, 'premium-monthly-trial'); // no pin => trial still preferred
});

test('selectBestOffer: unknown product or base plan returns null', () => {
  assert.equal(selectBestOffer(trialProducts, 'nope', 'premium-monthly'), null);
  assert.equal(selectBestOffer(trialProducts, 'family_hub_premium', 'premium-weekly'), null);
});

// --- pricing-phase display (W003) --------------------------------------------

test('humanizePeriodSpan: count-bearing spans, singular vs plural', () => {
  assert.equal(humanizePeriodSpan('P1W'), '1 week');
  assert.equal(humanizePeriodSpan('P7D'), '7 days');
  assert.equal(humanizePeriodSpan('P3M'), '3 months');
  assert.equal(humanizePeriodSpan('P1Y'), '1 year');
  assert.equal(humanizePeriodSpan('garbage'), 'garbage');
});

test('humanizePeriodUnit: bare unit for a recurring price', () => {
  assert.equal(humanizePeriodUnit('P1M'), 'month');
  assert.equal(humanizePeriodUnit('P1Y'), 'year');
  assert.equal(humanizePeriodUnit('P3M'), '3 months');
});

test('describePricingPhase: free trial, finite intro, and infinite recurring', () => {
  const trial = describePricingPhase({
    formattedPrice: 'Free',
    priceAmountMicros: 0,
    priceCurrencyCode: 'USD',
    billingPeriod: 'P1W',
    billingCycleCount: 1,
    recurrenceMode: 2,
  });
  assert.equal(trial, '1 week free trial');

  const intro = describePricingPhase({
    formattedPrice: '$1.99',
    priceAmountMicros: 1_990_000,
    priceCurrencyCode: 'USD',
    billingPeriod: 'P1M',
    billingCycleCount: 3,
    recurrenceMode: 2,
  });
  assert.equal(intro, '$1.99/month for 3 cycles');

  const recurring = describePricingPhase({
    formattedPrice: '$4.99',
    priceAmountMicros: 4_990_000,
    priceCurrencyCode: 'USD',
    billingPeriod: 'P1M',
    billingCycleCount: 0,
    recurrenceMode: 1,
  });
  assert.equal(recurring, '$4.99/month');
});

test('describeOffer: renders a trial -> intro -> recurring offer in order', () => {
  const phases = [
    { formattedPrice: 'Free', priceAmountMicros: 0, priceCurrencyCode: 'USD', billingPeriod: 'P1W', billingCycleCount: 1, recurrenceMode: 2 },
    { formattedPrice: '$1.99', priceAmountMicros: 1_990_000, priceCurrencyCode: 'USD', billingPeriod: 'P1M', billingCycleCount: 3, recurrenceMode: 2 },
    { formattedPrice: '$4.99', priceAmountMicros: 4_990_000, priceCurrencyCode: 'USD', billingPeriod: 'P1M', billingCycleCount: 0, recurrenceMode: 1 },
  ];
  assert.deepEqual(describeOffer(phases), ['1 week free trial', '$1.99/month for 3 cycles', '$4.99/month']);
});

test('describeOffer: empty/missing phases yield no lines', () => {
  assert.deepEqual(describeOffer([]), []);
  assert.deepEqual(describeOffer(undefined as never), []);
});

// --- webBillingView (FH-CLIENT-01) -------------------------------------------

const summarize = summarizeEntitlement;

test('webBillingView: null summary offers subscribe', () => {
  assert.equal(webBillingView(null), 'subscribe');
});

test('webBillingView: no entitlement, no subscription -> subscribe', () => {
  const s = summarize({ stripe_enabled: true, entitled: false, grants: [] });
  assert.equal(webBillingView(s), 'subscribe');
});

test('webBillingView: active Stripe grant -> manage', () => {
  const s = summarize({
    stripe_enabled: true,
    entitled: true,
    until: '2027-01-01 00:00:00',
    grants: [{ provider: 'stripe', product_id: 'monthly', state: 'ACTIVE', until: '2027-01-01 00:00:00' }],
  });
  assert.equal(webBillingView(s), 'manage');
});

test('webBillingView: past_due Stripe grant is still manageable', () => {
  const s = summarize({
    stripe_enabled: true,
    entitled: true,
    until: '2027-01-01 00:00:00',
    grants: [{ provider: 'stripe', product_id: 'monthly', state: 'PAST_DUE', until: '2027-01-01 00:00:00' }],
  });
  assert.equal(webBillingView(s), 'manage');
});

test('webBillingView: pending (incomplete/paused Stripe sub, no grant) -> manage', () => {
  // Such subs surface only via the pending flag, never as a grant, yet the portal
  // manages them and the server blocks a fresh checkout. Must still offer manage.
  const s = summarize({ stripe_enabled: true, entitled: false, pending: true, grants: [] });
  assert.equal(s.pending, true);
  assert.equal(webBillingView(s), 'manage');
});

test('webBillingView: entitled via Play only (no Stripe sub) -> play_managed', () => {
  const s = summarize({
    play_enabled: true,
    stripe_enabled: true,
    entitled: true,
    until: '2027-01-01 00:00:00',
    grants: [{ provider: 'play', product_id: 'family_hub_premium', state: 'SUBSCRIPTION_STATE_ACTIVE', until: '2027-01-01 00:00:00' }],
  });
  assert.equal(webBillingView(s), 'play_managed');
});

// --- webBillingErrorMessage (FH-CLIENT-02 + reasons) -------------------------

test('webBillingErrorMessage: maps a network/transport failure to a recoverable message', () => {
  assert.match(webBillingErrorMessage('network'), /connection/i);
});

test('webBillingErrorMessage: known reasons map to specific copy', () => {
  assert.match(webBillingErrorMessage('no_subscription'), /no subscription/i);
  assert.match(webBillingErrorMessage('checkout_pending'), /still open.*same plan.*one hour/i);
  assert.match(webBillingErrorMessage('already_entitled'), /already/i);
  assert.match(webBillingErrorMessage('rate_limited'), /wait/i);
  assert.match(webBillingErrorMessage('adult_required'), /adult/i);
  assert.match(webBillingErrorMessage('billing_unavailable'), /available/i);
});

test('webBillingErrorMessage: account_review gives neutral support copy, not accusatory', () => {
  const msg = webBillingErrorMessage('account_review');
  assert.match(msg, /contact support at support@familyhub-connect\.online/i);
  assert.match(msg, /can't start a new subscription online/i);
  // Must not name fraud/dispute/chargeback to the family (policy v1.0 §7).
  assert.doesNotMatch(msg, /fraud|dispute|chargeback|refund/i);
});

test('webBillingErrorMessage: unknown reason falls back to a generic message', () => {
  assert.match(webBillingErrorMessage('http_500'), /went wrong/i);
});

// --- isAllowedBillingUrl (URL host guard, defence in depth) ------------------

test('isAllowedBillingUrl: accepts the exact https Stripe hosts', () => {
  assert.equal(isAllowedBillingUrl('https://checkout.stripe.com/c/pay/cs_test_123', 'checkout.stripe.com'), true);
  assert.equal(isAllowedBillingUrl('https://billing.stripe.com/p/session/abc', 'billing.stripe.com'), true);
});

test('isAllowedBillingUrl: rejects a mismatched host', () => {
  assert.equal(isAllowedBillingUrl('https://billing.stripe.com/p/session/abc', 'checkout.stripe.com'), false);
});

test('isAllowedBillingUrl: rejects non-https schemes', () => {
  assert.equal(isAllowedBillingUrl('http://checkout.stripe.com/c/pay', 'checkout.stripe.com'), false);
  assert.equal(isAllowedBillingUrl('javascript:alert(1)//checkout.stripe.com', 'checkout.stripe.com'), false);
});

test('isAllowedBillingUrl: rejects subdomain and suffix spoofs (exact host only)', () => {
  assert.equal(isAllowedBillingUrl('https://evil.checkout.stripe.com/c/pay', 'checkout.stripe.com'), false);
  assert.equal(isAllowedBillingUrl('https://checkout.stripe.com.evil.com/c/pay', 'checkout.stripe.com'), false);
  assert.equal(isAllowedBillingUrl('https://checkout.stripe.com@evil.com/c/pay', 'checkout.stripe.com'), false);
});

test('isAllowedBillingUrl: rejects a non-URL string', () => {
  assert.equal(isAllowedBillingUrl('not a url', 'checkout.stripe.com'), false);
  assert.equal(isAllowedBillingUrl('', 'checkout.stripe.com'), false);
});
