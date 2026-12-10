import { useCallback, useEffect, useRef, useState } from 'react';
import useAuth from '../context/useAuth';
import { billingCatalog, type BillingPlanConfig } from '../config/billing';
import {
  fetchEntitlement,
  fetchNativeOffers,
  getBillingPlugin,
  isNativePlatform,
  restorePurchases,
  startPurchase,
  verifyPurchaseToken,
  type EntitlementSummary,
  type PurchaseResult,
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

  // Native: a purchase that completes later (PENDING -> PURCHASED) or while the
  // app was away arrives as a 'purchaseUpdated' event. Verify it, then refresh.
  useEffect(() => {
    if (!native) return;
    const plugin = getBillingPlugin();
    if (!plugin) return;
    let removeHandle: (() => Promise<void>) | null = null;
    let cancelled = false;
    plugin
      .addListener('purchaseUpdated', (update) => {
        void (async () => {
          await verifyPurchaseToken(update.purchaseToken, csrfRef.current);
          await refresh();
        })();
      })
      .then((handle) => {
        if (cancelled) void handle.remove();
        else removeHandle = handle.remove;
      })
      .catch(() => {
        /* listener unavailable; restore() still covers recovery */
      });
    return () => {
      cancelled = true;
      if (removeHandle) void removeHandle();
    };
  }, [native, refresh]);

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

  return { entitlement, loading, native, offers, busy, lastResult, refresh, subscribe, restore };
}
