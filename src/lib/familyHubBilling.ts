/*
 * FamilyHubBilling — web-app copy of the native Play Billing plugin contract.
 *
 * The authoritative reference is mobile/android-shell/billing-bridge/
 * family-hub-billing.ts in the Android shell. This copy is what the web app
 * compiles against. Keep the two in sync.
 *
 * The native plugin does ONLY the Google Play Billing dance and returns the
 * purchaseToken. It never sees the session cookie and stores no account token.
 * The web app makes every authenticated server call; entitlement is decided only
 * by the server after it verifies the token.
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
   */
  isAvailable(): Promise<{ available: boolean; subscriptionsSupported?: boolean; reason?: string }>;

  getSubscriptions(options: {
    productIds: string[];
  }): Promise<{ products: FamilyHubSubscriptionProduct[] }>;

  /**
   * obfuscatedAccountId MUST be the server launch ref so the server and Google
   * RTDN can correlate the purchase to the family. Resolves with the IMMEDIATE
   * outcome only; later updates arrive via the 'purchaseUpdated' event.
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

  addListener(
    eventName: 'purchaseUpdated',
    listener: (update: FamilyHubPurchaseUpdate) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}
