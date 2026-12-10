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

/** One ordered pricing phase of an offer (free trial, intro, then recurring). */
export interface FamilyHubPricingPhase {
  /** Localised, e.g. "$4.99". */
  formattedPrice: string;
  /** Price in micros of the currency unit (1_000_000 = 1 unit); 0 for a free phase. */
  priceAmountMicros: number;
  priceCurrencyCode: string;
  /** ISO-8601 duration, e.g. "P1M", "P1Y". */
  billingPeriod: string;
  /** How many cycles this phase lasts (finite phases); 0 for the open-ended phase. */
  billingCycleCount: number;
  /** Play RecurrenceMode: 1 INFINITE_RECURRING, 2 FINITE_RECURRING, 3 NON_RECURRING. */
  recurrenceMode: number;
}

export interface FamilyHubSubscriptionOffer {
  basePlanId: string;
  /** null for the base plan itself; set for a discount/intro offer. */
  offerId: string | null;
  /** Opaque token passed straight back into purchase(). */
  offerToken: string;
  /** Ordered pricing phases for this offer, for display before launch. */
  pricingPhases: FamilyHubPricingPhase[];
}

export interface FamilyHubSubscriptionProduct {
  productId: string;
  offers: FamilyHubSubscriptionOffer[];
}

/** Payload of a 'purchaseUpdated' event. The server still verifies before granting. */
export interface FamilyHubPurchaseUpdate {
  purchaseToken: string;
  acknowledged: boolean;
  /** 1 = PURCHASED, 2 = PENDING. */
  state: number;
  products: string[];
}

export interface FamilyHubBillingPlugin {
  /**
   * available means ONLY that a Billing connection was established on this
   * device — it is not a statement about eligibility or entitlement.
   * subscriptionsSupported reports whether the SUBSCRIPTIONS feature is usable.
   */
  isAvailable(): Promise<{ available: boolean; subscriptionsSupported?: boolean; reason?: string }>;

  getSubscriptions(options: {
    productIds: string[];
  }): Promise<{ products: FamilyHubSubscriptionProduct[] }>;

  /**
   * obfuscatedAccountId MUST be the server launch `ref` so the server and
   * Google RTDN can correlate the purchase to the family. Resolves with the
   * IMMEDIATE outcome only; later updates (e.g. PENDING -> PURCHASED) and
   * background completions arrive via the 'purchaseUpdated' event.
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

  /**
   * Fires for every purchase update the plugin sees — the second half of a
   * PENDING purchase, and purchases found on connection/resume (including ones
   * completed while the app was backgrounded or killed). The web app must POST
   * each purchaseToken to .../verify; entitlement is decided only by the server.
   */
  addListener(
    eventName: 'purchaseUpdated',
    listener: (update: FamilyHubPurchaseUpdate) => void,
  ): Promise<{ remove: () => Promise<void> }>;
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
