import { useCallback, useEffect, useRef, useState } from 'react';
import useAuth from '../context/useAuth';
import { billingCatalog, type BillingPlanConfig } from '../config/billing';
import {
  fetchEntitlement,
  fetchNativeOffers,
  isNativePlatform,
  openWebBillingPortal,
  restorePurchases,
  startPurchase,
  startWebCheckout,
  type EntitlementSummary,
  type PurchaseResult,
  type WebBillingPlan,
  type WebBillingResult,
} from '../lib/billing';
import type { FamilyHubSubscriptionProduct } from '../lib/familyHubBilling';

export interface UseBilling {
  /** null while the first entitlement load is in flight. */
  entitlement: EntitlementSummary | null;
  loading: boolean;
  /** Running inside the native Android shell (in-app purchase possible). */
  native: boolean;
  /** Native offer details per product (for pricing display); empty on web. */
  offers: FamilyHubSubscriptionProduct[];
  /** A subscribe/restore action is in progress. */
  busy: boolean;
  lastResult: PurchaseResult | null;
  refresh: () => Promise<void>;
  subscribe: (plan: BillingPlanConfig) => Promise<PurchaseResult>;
  restore: () => Promise<void>;
  /** Browser-only: start a Stripe Checkout for a web plan. Inert in the native shell. */
  webCheckout: (plan: WebBillingPlan) => Promise<WebBillingResult>;
  /** Browser-only: open the Stripe Billing Portal (manage/cancel). Inert in the native shell. */
  webPortal: () => Promise<WebBillingResult>;
}

const catalogProductIds = Array.from(new Set(billingCatalog.map((p) => p.productId)));

export default function useBilling(): UseBilling {
  const { csrfToken } = useAuth();
  const [entitlement, setEntitlement] = useState<EntitlementSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [offers, setOffers] = useState<FamilyHubSubscriptionProduct[]>([]);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<PurchaseResult | null>(null);
  const native = isNativePlatform();
  const csrfRef = useRef(csrfToken);
  csrfRef.current = csrfToken;

  const refresh = useCallback(async () => {
    try {
      setEntitlement(await fetchEntitlement());
    } catch {
      // Leave the previous value; the page shows a neutral state.
    }
  }, []);

  // First load: entitlement, plus native offers for pricing display.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await refresh();
      if (native) {
        const loaded = await fetchNativeOffers(catalogProductIds);
        if (!cancelled) setOffers(loaded);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [native, refresh]);

  // The GLOBAL 'purchaseUpdated' listener (for purchases that complete later or
  // while the app was away) is owned app-wide by useBillingLifecycle(), mounted
  // once in MainLayout, so coverage no longer depends on this page being open.

  const subscribe = useCallback(
    async (plan: BillingPlanConfig): Promise<PurchaseResult> => {
      setBusy(true);
      try {
        const result = await startPurchase(plan, csrfRef.current);
        setLastResult(result);
        await refresh();
        return result;
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const restore = useCallback(async () => {
    setBusy(true);
    try {
      await restorePurchases(csrfRef.current);
      await refresh();
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  // Browser-only Stripe actions. The caller (SubscriptionPage, !native only)
  // navigates to the returned URL; we never run these inside the Android shell.
  const webCheckout = useCallback(async (plan: WebBillingPlan): Promise<WebBillingResult> => {
    setBusy(true);
    try {
      return await startWebCheckout(plan, csrfRef.current);
    } finally {
      setBusy(false);
    }
  }, []);

  const webPortal = useCallback(async (): Promise<WebBillingResult> => {
    setBusy(true);
    try {
      return await openWebBillingPortal(csrfRef.current);
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    entitlement,
    loading,
    native,
    offers,
    busy,
    lastResult,
    refresh,
    subscribe,
    restore,
    webCheckout,
    webPortal,
  };
}
