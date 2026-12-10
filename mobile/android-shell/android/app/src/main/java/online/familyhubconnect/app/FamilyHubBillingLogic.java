package online.familyhubconnect.app;

import java.util.List;

/**
 * Pure, Android-free decision logic for {@link FamilyHubBillingPlugin}.
 *
 * These are the two N002 callback-interleaving decisions Codex reproduced as
 * defects against commit 0a5f84b (exchange from-codex 2026-12-10T0827Z):
 *
 *  1. Connection admission ({@link #connectGate}) — a caller must NOT start a
 *     second Play connection while one is already CONNECTING; it queues instead.
 *     The old code's {@code synchronized} block guarded only the invocation, not
 *     the pending-connection lifecycle, so two callers before either setup
 *     callback could each call {@code startConnection}.
 *
 *  2. Purchase-update correlation ({@link #decidePending}) — {@code
 *     onPurchasesUpdated} is a GLOBAL callback, not scoped to our
 *     {@code launchBillingFlow}. A reservation may only be resolved once its flow
 *     has actually LAUNCHED, and an OK update resolves it only when a purchase
 *     carries exactly the reserved product id. Otherwise the update belongs to
 *     someone/something else and the reservation is left intact. The old code
 *     resolved the waiting call with whatever arrived first.
 *
 * Kept free of Android and Billing-Library types on purpose: the caller reduces
 * the SDK result to primitives, so this class is deterministically unit-testable
 * on a plain JVM (see FamilyHubBillingLogicTest) with no device or Play provider.
 */
final class FamilyHubBillingLogic {

    private FamilyHubBillingLogic() {}

    /** Lifecycle of the single shared Play Billing connection. */
    enum ConnState { DISCONNECTED, CONNECTING, CONNECTED }

    /** What a new {@code ensureConnected} caller should do, given current state. */
    enum ConnectGate { START_NOW, QUEUE, READY_NOW }

    /**
     * Admission decision for connection setup (N002 defect 1).
     *
     * @param state       current connection lifecycle state
     * @param clientReady whether the underlying BillingClient reports ready
     * @return READY_NOW if already connected and ready; QUEUE if a connection is
     *         in flight (do not start another); START_NOW otherwise.
     */
    static ConnectGate connectGate(ConnState state, boolean clientReady) {
        if (state == ConnState.CONNECTED && clientReady) {
            return ConnectGate.READY_NOW;
        }
        if (state == ConnState.CONNECTING) {
            return ConnectGate.QUEUE;
        }
        return ConnectGate.START_NOW;
    }

    /** What an incoming purchase update does to the single in-flight reservation. */
    enum PendingAction { NONE, RESOLVE_SUCCESS, RESOLVE_CANCELLED, REJECT_FAILED }

    /** Decision plus, for RESOLVE_SUCCESS, which purchase in the update is ours. */
    static final class UpdateDecision {
        final PendingAction action;
        final int purchaseIndex;

        UpdateDecision(PendingAction action, int purchaseIndex) {
            this.action = action;
            this.purchaseIndex = purchaseIndex;
        }
    }

    /**
     * Correlate an {@code onPurchasesUpdated} event with the in-flight purchase()
     * reservation (N002 defect 2).
     *
     * @param isOk               result code was OK
     * @param isCancel           result code was USER_CANCELED
     * @param productsPerPurchase product-id list for each purchase in the update,
     *                            in delivery order (null if the SDK gave none)
     * @param expectedProductId  the reserved call's product id, or null if none
     * @param launched           whether the reserved call has actually launched
     *                            its billing flow yet
     * @return NONE leaves the reservation untouched (unrelated/early update);
     *         RESOLVE_CANCELLED / REJECT_FAILED / RESOLVE_SUCCESS otherwise.
     *
     * Never suppresses the N003 event path — the caller still emits every purchase
     * regardless of this decision.
     */
    static UpdateDecision decidePending(boolean isOk, boolean isCancel,
            List<List<String>> productsPerPurchase, String expectedProductId, boolean launched) {
        // No reservation, or it has not launched its flow yet: any update now must
        // be unrelated to it, so leave it alone.
        if (expectedProductId == null || !launched) {
            return new UpdateDecision(PendingAction.NONE, -1);
        }
        // A cancel can only be the outcome of the flow this reservation launched.
        if (isCancel) {
            return new UpdateDecision(PendingAction.RESOLVE_CANCELLED, -1);
        }
        // A definite non-OK (and non-cancel) outcome for the launched flow.
        if (!isOk || productsPerPurchase == null) {
            return new UpdateDecision(PendingAction.REJECT_FAILED, -1);
        }
        // OK: resolve only if a purchase correlates to exactly the reserved product.
        for (int i = 0; i < productsPerPurchase.size(); i++) {
            List<String> prods = productsPerPurchase.get(i);
            if (prods != null && prods.size() == 1 && expectedProductId.equals(prods.get(0))) {
                return new UpdateDecision(PendingAction.RESOLVE_SUCCESS, i);
            }
        }
        // OK but nothing matches our product: it is someone else's purchase.
        return new UpdateDecision(PendingAction.NONE, -1);
    }
}
