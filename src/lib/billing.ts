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
import type { FamilyHubBillingPlugin, FamilyHubSubscriptionProduct } from './familyHubBilling';
import type { BillingPlanConfig } from '../config/billing';
import {
  interpretLaunch,
  interpretVerify,
  selectOfferToken,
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
} from './billingLogic';
export { summarizeEntitlement, interpretLaunch, interpretVerify, selectOfferToken, isPendingState } from './billingLogic';

// --- Capacitor runtime (injected into the WebView by the native shell) --------

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  registerPlugin?: <T>(name: string) => T;
  getPlatform?: () => string;
}

declare global {
  interface Window {
    Capacitor?: CapacitorGlobal;
  }
}

function capacitor(): CapacitorGlobal | undefined {
  return typeof window !== 'undefined' ? window.Capacitor : undefined;
}

/** True only inside the native Android shell (not the plain website). */
export function isNativePlatform(): boolean {
  return capacitor()?.isNativePlatform?.() === true;
}

let cachedPlugin: FamilyHubBillingPlugin | null = null;

/** The native billing plugin, or null when not running natively. */
export function getBillingPlugin(): FamilyHubBillingPlugin | null {
  const c = capacitor();
  if (!c?.isNativePlatform?.() || typeof c.registerPlugin !== 'function') return null;
  if (!cachedPlugin) cachedPlugin = c.registerPlugin<FamilyHubBillingPlugin>('FamilyHubBilling');
  return cachedPlugin;
}

// --- Server calls -------------------------------------------------------------

export async function fetchEntitlement(): Promise<EntitlementSummary> {
  const { data } = await apiRequest<EntitlementResponse>('/api/family/billing');
  return summarizeEntitlement(data);
}

async function launch(plan: BillingPlanConfig, csrfToken: string | null): Promise<LaunchDecision> {
  const { status, data } = await apiRequest<{ launchRef?: string; error?: string; message?: string }>(
    '/api/family/billing/play/launch',
    {
      method: 'POST',
      csrfToken,
      body: { productId: plan.productId, basePlanId: plan.basePlanId, offerId: plan.offerId },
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

  const launched = await launch(plan, csrfToken);
  if (!launched.ok || !launched.ref) {
    return { status: launched.reason ?? 'launch_failed', message: launched.message };
  }

  const { products } = await plugin.getSubscriptions({ productIds: [plan.productId] });
  const offerToken = selectOfferToken(products ?? [], plan.productId, plan.basePlanId, plan.offerId);
  if (!offerToken) return { status: 'no_offer' };

  const outcome = await plugin.purchase({
    productId: plan.productId,
    offerToken,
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
