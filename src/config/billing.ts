/*
 * Family Hub subscription catalog (client-side display config).
 *
 * The SERVER's `play.products` allow-list — a closed map
 * {productId -> {basePlanId -> [offerId]}} — is authoritative; a launch for a
 * tuple the server does not allow is rejected with product_not_allowed. This
 * file only decides what the web app OFFERS to show, and the IDs here MUST match
 * the server allow-list and the Play Console products exactly.
 *
 * Final catalog (locked 2026-12-10): one subscription product with a monthly and
 * a yearly base plan, flat price for the whole family. Intended prices — set in
 * Play Console, surfaced to the app via getSubscriptions at runtime:
 *   premium-monthly : $9.99 / month   (offer premium-monthly-trial: 7-day free trial)
 *   premium-yearly  : $99.99 / year   (~2 months free)
 * Prices are NEVER hardcoded here; the UI shows them only once Google Play
 * returns them. Until the store products are live, getSubscriptions() returns
 * nothing, so the Subscription page shows the plan labels with a neutral
 * "prices load from Google Play" notice and keeps Subscribe disabled.
 *
 * VITE_BILLING_CATALOG may override this catalog with a JSON array of the same
 * shape (e.g. for a staging product set) without a code change.
 */

export interface BillingPlanConfig {
  /** Play subscription product id. */
  productId: string;
  /** Play base plan id within the product. */
  basePlanId: string;
  /** Optional Play offer id (a discount/intro offer); omit for the base plan. */
  offerId?: string;
  /** Display label. */
  label: string;
  /** Short description shown under the label. */
  blurb?: string;
}

const DEFAULT_CATALOG: BillingPlanConfig[] = [
  {
    productId: 'family_hub_premium',
    basePlanId: 'premium-monthly',
    label: 'Family Hub Premium — Monthly',
    blurb: 'Your whole family, one price. Billed monthly, cancel anytime.',
  },
  {
    productId: 'family_hub_premium',
    basePlanId: 'premium-yearly',
    label: 'Family Hub Premium — Yearly',
    blurb: 'Best value — about two months free. Billed yearly.',
  },
];

function parseEnvCatalog(): BillingPlanConfig[] | null {
  const raw = import.meta.env.VITE_BILLING_CATALOG;
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const cleaned = parsed.filter(
      (p): p is BillingPlanConfig =>
        p && typeof p.productId === 'string' && typeof p.basePlanId === 'string' && typeof p.label === 'string',
    );
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

const envCatalog = parseEnvCatalog();

/** The plans to display, from VITE_BILLING_CATALOG if set, else the default catalog. */
export const billingCatalog: BillingPlanConfig[] = envCatalog ?? DEFAULT_CATALOG;
