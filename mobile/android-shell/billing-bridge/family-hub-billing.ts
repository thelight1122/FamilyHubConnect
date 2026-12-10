/*
 * FamilyHubBilling — TypeScript interface for the native Play Billing bridge.
 *
 * This is the CONTRACT between the hosted web app and the native plugin
 * (FamilyHubBillingPlugin.java in the Android shell). The shell loads the live
 * site, and Capacitor exposes registered native plugins on
 * window.Capacitor.Plugins, so the web app can obtain the plugin with
 * registerPlugin('FamilyHubBilling') and call it only when running natively.
 *
 * This file lives in the shell repo as the reference definition. The consuming
 * copy belongs in the web app (src/), where the billing UI calls the server
 * contract v0.1 endpoints and delegates ONLY the Play purchase UI to native.
 *
 * Flow (thin-native; the plugin never sees the session cookie or account token):
 *   1. web: GET  /api/family/billing                 -> current entitlement
 *   2. web: POST /api/family/billing/play/launch      -> { ref, productId, basePlanId, offerId? }
 *   3. native: getSubscriptions({ productIds:[productId] }) -> offerToken for basePlanId/offerId
 *   4. native: purchase({ productId, offerToken, obfuscatedAccountId: ref })
 *   5. web: POST /api/family/billing/play/verify      with { purchaseToken }
 *   6. restore: native queryPurchases() -> re-POST each purchaseToken to /verify
 */

export interface FamilyHubSubscriptionOffer {
  basePlanId: string;
  /** null for the base plan itself; set for a discount/intro offer. */
  offerId: string | null;
  /** Opaque token passed straight back into purchase(). */
  offerToken: string;
}

export interface FamilyHubSubscriptionProduct {
  productId: string;
  offers: FamilyHubSubscriptionOffer[];
}

export interface FamilyHubBillingPlugin {
  /** True once a Billing connection is established on this device. */
  isAvailable(): Promise<{ available: boolean; reason?: string }>;

  getSubscriptions(options: {
    productIds: string[];
  }): Promise<{ products: FamilyHubSubscriptionProduct[] }>;

  /**
   * obfuscatedAccountId MUST be the server launch `ref` so the server and
   * Google RTDN can correlate the purchase to the family.
   * Purchase state: 1 = PURCHASED, 2 = PENDING.
   */
  purchase(options: {
    productId: string;
    offerToken: string;
    obfuscatedAccountId: string;
  }): Promise<{
    cancelled: boolean;
    purchaseToken?: string;
    productId?: string;
    acknowledged?: boolean;
    state?: number;
  }>;

  queryPurchases(): Promise<{
    purchases: Array<{
      productId: string;
      purchaseToken: string;
      acknowledged: boolean;
      state: number;
    }>;
  }>;
}

/*
 * In the web app:
 *
 *   import { registerPlugin, Capacitor } from '@capacitor/core';
 *   const Billing = registerPlugin<FamilyHubBillingPlugin>('FamilyHubBilling');
 *   const isNative = Capacitor.isNativePlatform?.() === true;
 *
 * Guard every native call behind isNative; on the web keep today's behaviour
 * (no in-app billing).
 */
