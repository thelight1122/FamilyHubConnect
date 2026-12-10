import { useEffect, useRef } from 'react';
import useAuth from '../context/useAuth';
import {
  getBillingPlugin,
  isNativePlatform,
  normalizeListenerHandle,
  restorePurchases,
  verifyPurchaseToken,
} from '../lib/billing';
import type { FamilyHubPurchaseUpdate } from '../lib/familyHubBilling';

/**
 * App-level billing lifecycle (W002).
 *
 * A Play purchase can complete after the purchase() call returns — a PENDING
 * subscription that clears later, or a purchase finished while the app was in
 * the background. Google delivers these through the GLOBAL `purchaseUpdated`
 * event, which fires regardless of which screen is open. Previously the only
 * listener lived inside useBilling(), mounted solely by SubscriptionPage, so a
 * completion that arrived while the user was anywhere else was dropped until
 * they happened to reopen that page.
 *
 * This hook owns that listener for the whole authenticated adult session:
 *  - register the purchaseUpdated listener once (verify every token server-side);
 *  - on mount, reconcile any purchase Play already knows about (catches a
 *    completion that landed before the listener was attached, and — because the
 *    native plugin re-emits current purchases on resume — keeps coverage across
 *    app resume while this listener stays mounted);
 *  - tear down on unmount or when the account/role changes.
 *
 * Mount it exactly once, high in the tree (MainLayout). Children still use
 * useBilling() for entitlement display and the subscribe/restore actions.
 */
export default function useBillingLifecycle(): void {
  const { role, currentUser, csrfToken } = useAuth();
  const csrfRef = useRef(csrfToken);
  // Keep the latest CSRF token available to the long-lived listener without
  // re-subscribing it on every token refresh (ref written in an effect, never
  // during render).
  useEffect(() => {
    csrfRef.current = csrfToken;
  }, [csrfToken]);

  const accountId = currentUser?.id ?? null;
  const isAdult = role === 'adult';

  useEffect(() => {
    if (!isAdult || !accountId || !isNativePlatform()) return;
    const plugin = getBillingPlugin();
    if (!plugin) return;

    let cancelled = false;
    let removeHandle: (() => Promise<void>) | null = null;

    // addListener() returns the handle SYNCHRONOUSLY on the installed bridge (and
    // a Promise on others); normalizeListenerHandle accepts either, so this never
    // throws "then is not a function" and the restore + cleanup below always run.
    const handler = (update: FamilyHubPurchaseUpdate) => {
      void verifyPurchaseToken(update.purchaseToken, csrfRef.current).catch(() => {
        /* server verify is the authority; a transient failure is retried on the
           next purchaseUpdated / resume / restore */
      });
    };
    normalizeListenerHandle(plugin.addListener('purchaseUpdated', handler))
      .then((remove) => {
        if (cancelled) void remove();
        else removeHandle = remove;
      })
      .catch(() => {
        /* listener unavailable; the mount-time reconcile below still runs */
      });

    // Catch anything that completed before this listener was attached.
    void restorePurchases(csrfRef.current).catch(() => {});

    return () => {
      cancelled = true;
      if (removeHandle) void removeHandle();
    };
    // Re-run (teardown + re-attach) when the account or role changes, so a sign
    // out / switch never leaves a listener bound to the previous account.
  }, [isAdult, accountId]);
}
