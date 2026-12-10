/*
 * Family Hub subscription catalog (client-side display config).
 *
 * The SERVER's `play.products` config (productId -> allowed basePlanIds) is
 * authoritative; a launch for a product/base-plan the server does not allow is
 * rejected with product_not_allowed. This file only decides what the web app
 * OFFERS to show, and the IDs here must match the server config and the Play
 * Console products once those exist.
 *
 * The defaults below are PLACEHOLDERS. They are safe: with no real Play products
 * the native getSubscriptions() returns nothing and a launch for an unknown
 * product is refused server-side, so the Subscription page simply shows the
 * labels and a "not yet available" state. Replace them (or set
 * VITE_BILLING_CATALOG to a JSON array of the same shape) before any live use.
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

const PLACEHOLDER_CATALOG: BillingPlanConfig[] = [
  {
    productId: 'family_hub_premium',
    basePlanId: 'premium-monthly',
    label: 'Family Hub Premium — Monthly',
    blurb: 'Placeholder plan. Real product/base-plan IDs must be set in Play Console and the server play.products config.',
  },
  {
    productId: 'family_hub_premium',
    basePlanId: 'premium-yearly',
    label: 'Family Hub Premium — Yearly',
    blurb: 'Placeholder plan. Real product/base-plan IDs must be set in Play Console and the server play.products config.',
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

/** The plans to display, from VITE_BILLING_CATALOG if set, else placeholders. */
export const billingCatalog: BillingPlanConfig[] = envCatalog ?? PLACEHOLDER_CATALOG;

/** True while the placeholder catalog is in use (nothing real configured yet). */
export const billingCatalogIsPlaceholder = envCatalog === null;
