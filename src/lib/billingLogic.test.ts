import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  interpretLaunch,
  interpretVerify,
  isPendingState,
  selectOfferToken,
  summarizeEntitlement,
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

test('summarizeEntitlement: empty/missing fields are safe', () => {
  const s = summarizeEntitlement({});
  assert.equal(s.entitled, false);
  assert.equal(s.pending, false);
  assert.equal(s.playEnabled, false);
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
