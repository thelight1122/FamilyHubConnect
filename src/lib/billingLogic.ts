/*
 * Pure billing decision logic — no network, no WebView, no import.meta.env.
 *
 * Split out from billing.ts so it can be unit-tested directly under
 * `node --test` (billingLogic.test.ts) without loading the API client or Vite
 * runtime config. billing.ts imports these and adds the IO + orchestration.
 */

import type {
  FamilyHubPricingPhase,
  FamilyHubSubscriptionOffer,
  FamilyHubSubscriptionProduct,
} from './familyHubBilling';

export interface BillingGrant {
  provider: string;
  product_id: string;
  state: string;
  until: string | null;
}

export interface EntitlementResponse {
  ok?: boolean;
  play_enabled?: boolean;
  /** Browser billing capability flag (Stripe). NOT permission to show checkout natively. */
  stripe_enabled?: boolean;
  entitled?: boolean;
  /** Top-level pending from the server (e.g. a Stripe sub that is not yet granting). */
  pending?: boolean;
  until?: string | null;
  grants?: BillingGrant[];
}

export interface EntitlementSummary {
  playEnabled: boolean;
  stripeEnabled: boolean;
  entitled: boolean;
  pending: boolean;
  until: string | null;
  grants: BillingGrant[];
}

export type LaunchReason = 'already_entitled' | 'rate_limited' | 'product_not_allowed' | 'launch_failed';

export interface LaunchDecision {
  ok: boolean;
  ref?: string;
  reason?: LaunchReason;
  message?: string;
}

export type VerifyOutcome = 'granted' | 'pending' | 'inactive' | 'rate_limited' | 'failed';

/** A Play grant state that means "currently pending", not yet granting. */
export function isPendingState(state: string): boolean {
  return state.toUpperCase().includes('PENDING');
}

/** Reduce the server entitlement payload to what the UI needs. */
export function summarizeEntitlement(data: EntitlementResponse): EntitlementSummary {
  const grants = Array.isArray(data.grants) ? data.grants : [];
  const entitled = data.entitled === true;
  // Active always wins: only surface pending when NOT entitled. Pending comes from
  // the server's top-level flag (Stripe) OR the legacy Play pending-grant fallback.
  // A terminal/expired state never sets data.pending, so it cannot show pending forever.
  const pending =
    !entitled &&
    (data.pending === true || grants.some((g) => isPendingState(String(g.state ?? ''))));
  return {
    playEnabled: data.play_enabled === true,
    stripeEnabled: data.stripe_enabled === true,
    entitled,
    pending,
    until: data.until ?? null,
    grants,
  };
}

// --- Web (browser) Stripe billing: UI decisions ------------------------------

/** What the browser SubscriptionPage should offer for the current entitlement. */
export type WebBillingView = 'manage' | 'subscribe' | 'play_managed';

/**
 * Decide which web billing action to surface, from the server entitlement.
 *
 * - 'manage': a Stripe subscription object exists and is managed in the Stripe
 *   portal. Active/trialing/past_due surface as a `provider:'stripe'` grant;
 *   incomplete and paused subs surface only via `pending`. All are portal-
 *   manageable, and the server BLOCKS a fresh checkout while such a sub exists
 *   (checkout_pending), so the portal is the correct path. The caller applies a
 *   bounded fallback: if the portal then reports no_subscription — an open
 *   checkout session that never became a subscription, or a non-Stripe grant —
 *   it reveals the subscribe options instead of dead-ending.
 * - 'play_managed': entitled with NO Stripe subscription, i.e. granted through
 *   Google Play. The Stripe portal cannot manage it (it would 400 no_subscription),
 *   so we do not offer it.
 * - 'subscribe': no entitlement and no Stripe subscription — offer checkout.
 *
 * Note we do NOT reduce "manage" to "has a Stripe grant": incomplete/paused subs
 * are manageable yet appear only as `pending`, so requiring a grant would hide the
 * portal from families who need it.
 */
export function webBillingView(summary: EntitlementSummary | null): WebBillingView {
  if (!summary) return 'subscribe';
  const hasStripeSubscription = summary.grants.some((g) => g.provider === 'stripe') || summary.pending;
  if (hasStripeSubscription) return 'manage';
  if (summary.entitled) return 'play_managed';
  return 'subscribe';
}

/**
 * True when `url` is an https URL whose host is EXACTLY `host`. The client
 * re-checks the server-minted Stripe URL before navigating, as defence in depth
 * (the server already enforces this), so a malformed or tampered response can
 * never redirect the user off the expected Stripe host. Exact hostname match:
 * a subdomain (evil.checkout.stripe.com) or suffix (checkout.stripe.com.evil.com)
 * is rejected, as is any non-https scheme.
 */
export function isAllowedBillingUrl(url: string, host: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === host;
  } catch {
    return false;
  }
}

/** Friendly text for a web billing failure reason (checkout/portal), incl. 'network'. */
export function webBillingErrorMessage(reason: string): string {
  switch (reason) {
    case 'already_entitled':
      return 'You already have an active subscription.';
    case 'checkout_pending':
      return 'A checkout is still open. Select the same plan again to resume it, or wait until it expires — up to one hour after you started it — before choosing another plan.';
    case 'no_subscription':
      return "There's no subscription to manage yet.";
    case 'account_review':
      // Server returns HTTP 403 account_review when the family is under owner
      // review (lost dispute / fraud hold). Neutral, non-accusatory copy per the
      // owner-approved revocation policy v1.0 §7; no new subscription can start
      // online until the owner clears the review.
      return "This account can't start a new subscription online right now. Please contact support at support@familyhub-connect.online.";
    case 'rate_limited':
      return 'Too many attempts just now — please wait a minute and try again.';
    case 'adult_required':
      return 'Only an adult in the family can manage the subscription.';
    case 'billing_unavailable':
      return "Online billing isn't available right now. Please try again later.";
    case 'network':
      return "We couldn't reach the billing service. Check your connection and try again.";
    default:
      return 'Something went wrong starting that. Please try again.';
  }
}

/** Map the launch endpoint result to a decision. Server returns { launchRef }. */
export function interpretLaunch(
  status: number,
  data: { ok?: boolean; launchRef?: string; error?: string; message?: string },
): LaunchDecision {
  if (status >= 200 && status < 300 && data.ok !== false && typeof data.launchRef === 'string') {
    return { ok: true, ref: data.launchRef };
  }
  if (status === 409 || data.error === 'already_entitled') {
    return { ok: false, reason: 'already_entitled', message: data.message };
  }
  if (status === 429 || data.error === 'rate_limited') {
    return { ok: false, reason: 'rate_limited', message: data.message };
  }
  if (status === 400 || data.error === 'product_not_allowed') {
    return { ok: false, reason: 'product_not_allowed', message: data.message };
  }
  return { ok: false, reason: 'launch_failed', message: data.message ?? data.error };
}

/** Map the verify endpoint result to an outcome. Server returns { status }. */
export function interpretVerify(
  status: number,
  data: { ok?: boolean; status?: string; error?: string },
): VerifyOutcome {
  if (status === 429 || data.error === 'rate_limited') return 'rate_limited';
  if (status >= 200 && status < 300 && data.ok !== false) {
    if (data.status === 'granted' || data.status === 'pending' || data.status === 'inactive') {
      return data.status;
    }
    return 'inactive';
  }
  return 'failed';
}

/**
 * Pick the offer for a plan from the native getSubscriptions() result.
 * A plan with no offerId matches the base-plan offer (offerId === null); a plan
 * with an offerId matches that specific offer. Returns null if not found.
 */
export function selectOffer(
  products: FamilyHubSubscriptionProduct[],
  productId: string,
  basePlanId: string,
  offerId?: string,
): FamilyHubSubscriptionOffer | null {
  const product = products.find((p) => p.productId === productId);
  if (!product) return null;
  const offer = product.offers.find(
    (o) => o.basePlanId === basePlanId && (offerId == null ? o.offerId == null : o.offerId === offerId),
  );
  return offer ?? null;
}

/** The opaque offerToken for a plan, or null if the offer is not found. */
export function selectOfferToken(
  products: FamilyHubSubscriptionProduct[],
  productId: string,
  basePlanId: string,
  offerId?: string,
): string | null {
  const offer = selectOffer(products, productId, basePlanId, offerId);
  return offer ? offer.offerToken : null;
}

/**
 * Pick the BEST offer to present/purchase for a base plan.
 *
 * Google Play returns only the offers the signed-in user is ELIGIBLE for, so a
 * free-trial offer appearing here means this user can still take the trial. We
 * therefore prefer, in order:
 *   1. an explicitly pinned offerId (config can force a specific offer);
 *   2. an offer whose pricing opens with a free phase (the trial) — most
 *      favourable to an eligible new subscriber;
 *   3. the plain base-plan offer (offerId === null);
 *   4. failing all that, the first offer.
 * Returns null if the product/base plan has no offers for this user.
 */
export function selectBestOffer(
  products: FamilyHubSubscriptionProduct[],
  productId: string,
  basePlanId: string,
  preferredOfferId?: string,
): FamilyHubSubscriptionOffer | null {
  const product = products.find((p) => p.productId === productId);
  if (!product) return null;
  const candidates = product.offers.filter((o) => o.basePlanId === basePlanId);
  if (candidates.length === 0) return null;

  if (preferredOfferId != null) {
    const pinned = candidates.find((o) => o.offerId === preferredOfferId);
    if (pinned) return pinned;
  }
  const withTrial = candidates.find((o) =>
    o.pricingPhases.some((ph) => !ph.priceAmountMicros || ph.priceAmountMicros === 0),
  );
  if (withTrial) return withTrial;
  const base = candidates.find((o) => o.offerId == null);
  if (base) return base;
  return candidates[0];
}

// --- Pricing-phase display (W003) --------------------------------------------
//
// A Play subscription offer carries an ordered list of pricing phases: an
// optional free trial, an optional intro phase, then the recurring price.
// Showing only phase[0] (the old behaviour) hid intro/recurring terms and could
// present a "Free" trial as if it were the price. These helpers render every
// phase in order so the subscriber sees the full commitment before launch.

const RECURRENCE_FINITE = 2;

/** A period span with its count, e.g. "P1W" -> "1 week", "P3M" -> "3 months". */
export function humanizePeriodSpan(iso: string): string {
  const m = /^P(\d+)([DWMY])$/.exec(iso ?? '');
  if (!m) return iso ?? '';
  const n = Number(m[1]);
  const unit = { D: 'day', W: 'week', M: 'month', Y: 'year' }[m[2]] ?? m[2];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/** The bare unit for a recurring price, e.g. "P1M" -> "month", "P1Y" -> "year". */
export function humanizePeriodUnit(iso: string): string {
  const m = /^P(\d+)([DWMY])$/.exec(iso ?? '');
  if (!m) return iso ?? '';
  const unit = { D: 'day', W: 'week', M: 'month', Y: 'year' }[m[2]] ?? m[2];
  const n = Number(m[1]);
  return n === 1 ? unit : `${n} ${unit}s`;
}

/** Render one pricing phase as a short human string. */
export function describePricingPhase(phase: FamilyHubPricingPhase): string {
  const free = !phase.priceAmountMicros || phase.priceAmountMicros === 0;
  if (free) {
    return `${humanizePeriodSpan(phase.billingPeriod)} free trial`;
  }
  const perUnit = `${phase.formattedPrice}/${humanizePeriodUnit(phase.billingPeriod)}`;
  if (phase.recurrenceMode === RECURRENCE_FINITE && phase.billingCycleCount > 0) {
    const cycles = phase.billingCycleCount;
    return `${perUnit} for ${cycles} ${cycles === 1 ? 'cycle' : 'cycles'}`;
  }
  return perUnit;
}

/** Render every phase of an offer in order (trial -> intro -> recurring). */
export function describeOffer(phases: FamilyHubPricingPhase[]): string[] {
  return (phases ?? []).map(describePricingPhase);
}
