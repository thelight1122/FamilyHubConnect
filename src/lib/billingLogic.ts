/*
 * Pure billing decision logic — no network, no WebView, no import.meta.env.
 *
 * Split out from billing.ts so it can be unit-tested directly under
 * `node --test` (billingLogic.test.ts) without loading the API client or Vite
 * runtime config. billing.ts imports these and adds the IO + orchestration.
 */

import type { FamilyHubSubscriptionProduct } from './familyHubBilling';

export interface BillingGrant {
  provider: string;
  product_id: string;
  state: string;
  until: string | null;
}

export interface EntitlementResponse {
  ok?: boolean;
  play_enabled?: boolean;
  entitled?: boolean;
  until?: string | null;
  grants?: BillingGrant[];
}

export interface EntitlementSummary {
  playEnabled: boolean;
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
  const pending = !entitled && grants.some((g) => isPendingState(String(g.state ?? '')));
  return {
    playEnabled: data.play_enabled === true,
    entitled,
    pending,
    until: data.until ?? null,
    grants,
  };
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
 * Pick the offerToken for a plan from the native getSubscriptions() result.
 * A plan with no offerId matches the base-plan offer (offerId === null); a plan
 * with an offerId matches that specific offer. Returns null if not found.
 */
export function selectOfferToken(
  products: FamilyHubSubscriptionProduct[],
  productId: string,
  basePlanId: string,
  offerId?: string,
): string | null {
  const product = products.find((p) => p.productId === productId);
  if (!product) return null;
  const offer = product.offers.find(
    (o) => o.basePlanId === basePlanId && (offerId == null ? o.offerId == null : o.offerId === offerId),
  );
  return offer ? offer.offerToken : null;
}
