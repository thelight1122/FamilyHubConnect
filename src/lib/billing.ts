/*
 * Billing service — the web half of the Play Billing flow.
 *
 * Responsibilities:
 *  - Call the server contract v0.1 endpoints (GET entitlement, POST launch,
 *    POST verify) with the session cookie + CSRF token.
 *  - Drive the native plugin (getSubscriptions / purchase / queryPurchases /
 *    purchaseUpdated) ONLY when running inside the Android shell. On the plain
 *    web every native path is a no-op and today's behaviour is unchanged.
 *
 * All decision logic lives in billingLogic.ts (pure, unit-tested); this module
 * adds the IO and orchestration.
 */

import { apiRequest } from './apiClient';
import type { FamilyHubSubscriptionProduct } from './familyHubBilling';
import type { BillingPlanConfig } from '../config/billing';
import { getBillingPlugin } from './capacitorBilling';
import {
  interpretLaunch,
  interpretVerify,
  selectBestOffer,
  summarizeEntitlement,
  type EntitlementResponse,
  type EntitlementSummary,
  type LaunchDecision,
  type LaunchReason,
  type VerifyOutcome,
} from './billingLogic';

export type {
  BillingGrant,
  EntitlementResponse,
  EntitlementSummary,
  LaunchDecision,
  LaunchReason,
  VerifyOutcome,
  WebBillingView,
} from './billingLogic';
export {
  summarizeEntitlement,
  interpretLaunch,
  interpretVerify,
  selectOfferToken,
  selectOffer,
  selectBestOffer,
  describeOffer,
  describePricingPhase,
  isPendingState,
  webBillingView,
  webBillingErrorMessage,
} from './billingLogic';
export { getBillingPlugin, isNativePlatform, normalizeListenerHandle } from './capacitorBilling';

// --- Server calls -------------------------------------------------------------

export async function fetchEntitlement(): Promise<EntitlementSummary> {
  const { data } = await apiRequest<EntitlementResponse>('/api/family/billing');
  return summarizeEntitlement(data);
}

async function launch(
  plan: BillingPlanConfig,
  offerId: string | undefined,
  csrfToken: string | null,
): Promise<LaunchDecision> {
  const { status, data } = await apiRequest<{ launchRef?: string; error?: string; message?: string }>(
    '/api/family/billing/play/launch',
    {
      method: 'POST',
      csrfToken,
      // offerId is omitted (undefined) for the plain base plan; for the trial it
      // is the chosen offer, and the server binds the launch ref to it.
      body: { productId: plan.productId, basePlanId: plan.basePlanId, offerId },
    },
  );
  return interpretLaunch(status, data);
}

async function verify(purchaseToken: string, csrfToken: string | null): Promise<VerifyOutcome> {
  const { status, data } = await apiRequest<{ status?: string; error?: string }>(
    '/api/family/billing/play/verify',
    { method: 'POST', csrfToken, body: { purchaseToken } },
  );
  return interpretVerify(status, data);
}

// --- Orchestration ------------------------------------------------------------

export type PurchaseStatus =
  | 'granted'
  | 'pending'
  | 'inactive'
  | 'cancelled'
  | 'unsupported' // not running natively
  | 'unavailable' // billing not available on this device
  | 'no_offer' // the plan's offer was not found for this device/account
  | LaunchReason
  | 'failed';

export interface PurchaseResult {
  status: PurchaseStatus;
  message?: string;
}

/** Load the native offers for the configured catalog (empty off-native). */
export async function fetchNativeOffers(productIds: string[]): Promise<FamilyHubSubscriptionProduct[]> {
  const plugin = getBillingPlugin();
  if (!plugin || productIds.length === 0) return [];
  try {
    const { products } = await plugin.getSubscriptions({ productIds });
    return products ?? [];
  } catch {
    return [];
  }
}

/** Run the full launch -> native purchase -> verify flow for one plan. */
export async function startPurchase(
  plan: BillingPlanConfig,
  csrfToken: string | null,
): Promise<PurchaseResult> {
  const plugin = getBillingPlugin();
  if (!plugin) return { status: 'unsupported' };

  const availability = await plugin.isAvailable().catch(() => ({ available: false, reason: 'error' }));
  if (!availability.available) return { status: 'unavailable', message: availability.reason };

  // Resolve the offer FIRST (preferring an eligible free-trial offer), so the
  // launch ref is bound to the exact offer we will purchase. The server rejects
  // a purchase whose offer differs from the launch offer (launch_mismatch).
  const { products } = await plugin.getSubscriptions({ productIds: [plan.productId] });
  const offer = selectBestOffer(products ?? [], plan.productId, plan.basePlanId, plan.offerId);
  if (!offer) return { status: 'no_offer' };

  const launched = await launch(plan, offer.offerId ?? undefined, csrfToken);
  if (!launched.ok || !launched.ref) {
    return { status: launched.reason ?? 'launch_failed', message: launched.message };
  }

  const outcome = await plugin.purchase({
    productId: plan.productId,
    offerToken: offer.offerToken,
    obfuscatedAccountId: launched.ref,
  });
  if (outcome.cancelled) return { status: 'cancelled' };
  if (!outcome.purchaseToken) return { status: 'failed', message: 'no_purchase_token' };

  const verified = await verify(outcome.purchaseToken, csrfToken);
  return { status: verified };
}

/** Restore: re-verify every purchase Play already knows about. */
export async function restorePurchases(
  csrfToken: string | null,
): Promise<{ restored: number; outcomes: VerifyOutcome[] }> {
  const plugin = getBillingPlugin();
  if (!plugin) return { restored: 0, outcomes: [] };
  const { purchases } = await plugin.queryPurchases();
  const outcomes: VerifyOutcome[] = [];
  for (const p of purchases) {
    outcomes.push(await verify(p.purchaseToken, csrfToken));
  }
  return { restored: outcomes.filter((o) => o === 'granted').length, outcomes };
}

/** Verify a single token (used by the purchaseUpdated listener). */
export async function verifyPurchaseToken(purchaseToken: string, csrfToken: string | null): Promise<VerifyOutcome> {
  return verify(purchaseToken, csrfToken);
}

// --- Web (browser) Stripe billing ---------------------------------------------
//
// Consumption-only model: Family Hub Premium is sold on the WEB via Stripe
// Managed Payments (server contract STRIPE-BILLING-CONTRACT-v0.4.1). These two
// calls run ONLY in a browser — never inside the Android shell, where no
// purchase flow or checkout/portal link may appear (Google Play policy). The
// server is the sole authority: it mints a short-lived Stripe-hosted URL and
// the browser navigates to it. We re-check the returned host as defence in
// depth (the server already validates it) so we never redirect off-Stripe.

/** Web plans map to the server's Stripe price keys. */
export type WebBillingPlan = 'monthly' | 'yearly';

export type WebBillingResult =
  | { ok: true; url: string }
  | { ok: false; reason: string; message?: string };

function isAllowedBillingUrl(url: string, host: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === host;
  } catch {
    return false;
  }
}

async function requestBillingUrl(
  path: string,
  host: string,
  csrfToken: string | null,
  body?: unknown,
): Promise<WebBillingResult> {
  const { ok, status, data } = await apiRequest<{ url?: string }>(path, {
    method: 'POST',
    csrfToken,
    body,
  });
  if (ok && typeof data.url === 'string' && isAllowedBillingUrl(data.url, host)) {
    return { ok: true, url: data.url };
  }
  return { ok: false, reason: data.error ?? `http_${status}`, message: data.message };
}

/** Start a Stripe Checkout for a plan; resolves with the hosted checkout URL. */
export async function startWebCheckout(
  plan: WebBillingPlan,
  csrfToken: string | null,
): Promise<WebBillingResult> {
  return requestBillingUrl('/api/family/billing/stripe/checkout', 'checkout.stripe.com', csrfToken, {
    plan,
  });
}

/** Open the Stripe Billing Portal (manage/cancel); resolves with the portal URL. */
export async function openWebBillingPortal(csrfToken: string | null): Promise<WebBillingResult> {
  // The portal endpoint rejects any request body (no keys allowed), so send none.
  return requestBillingUrl('/api/family/billing/stripe/portal', 'billing.stripe.com', csrfToken);
}
