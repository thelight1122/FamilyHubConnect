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

    /**
     * The single shared Play connection's state machine + its queue of waiters,
     * made pure/testable (N002, N002-R1). The plugin wraps the Billing SDK around
     * it: it calls {@link #request} to decide whether to start/queue/run-now, then
     * on the SDK's listener callbacks calls {@link #setupFinished} / {@link
     * #disconnected} and invokes the returned waiters OUTSIDE any lock.
     *
     * N002-R1: {@link #disconnected} drains and returns the queued waiters so the
     * plugin can settle them with a retryable error — a connection lost DURING
     * setup must not strand a queued caller (and its purchase reservation) forever.
     *
     * N002-R2: every connection attempt has a GENERATION. {@link #request} returns
     * the generation it starts (on START_NOW); the plugin tags that attempt's SDK
     * listener with it and passes it back into {@link #setupFinished} / {@link
     * #disconnected}. A callback whose generation is not the current one is STALE
     * (its attempt was already settled and a newer one has begun) and is ignored —
     * so a delayed setup/disconnect callback from a previous attempt can never
     * settle, or change the state of, a newer attempt's waiters.
     */
    static final class Connection<W> {
        private ConnState state = ConnState.DISCONNECTED;
        private final java.util.List<W> waiters = new java.util.ArrayList<>();
        /** Id of the latest connection attempt; bumped on each START_NOW. */
        private long generation = 0L;

        /** The gate decision plus, for START_NOW, the generation that attempt owns. */
        static final class Admission {
            final ConnectGate gate;
            /** The attempt generation to tag the SDK listener with (START_NOW). */
            final long generation;

            Admission(ConnectGate gate, long generation) {
                this.gate = gate;
                this.generation = generation;
            }
        }

        /**
         * Decide what a caller does and enqueue it when it must wait. On QUEUE or
         * START_NOW the waiter is enqueued; START_NOW also moves to CONNECTING and
         * begins a NEW generation, so the caller must then start exactly one SDK
         * connection and tag its listener with {@link Admission#generation}.
         * READY_NOW does not enqueue (the caller runs immediately).
         */
        synchronized Admission request(W waiter, boolean clientReady) {
            ConnectGate gate = connectGate(state, clientReady);
            if (gate == ConnectGate.READY_NOW) return new Admission(gate, generation);
            waiters.add(waiter);
            if (gate == ConnectGate.START_NOW) {
                state = ConnState.CONNECTING;
                generation++;
            }
            return new Admission(gate, generation);
        }

        /**
         * Setup finished for attempt {@code gen}: set terminal state and return the
         * waiters to notify (cleared). A stale generation, or a non-CONNECTING state
         * (already settled), is ignored and drains nothing.
         */
        synchronized java.util.List<W> setupFinished(long gen, boolean ok) {
            if (gen != generation || state != ConnState.CONNECTING) {
                return new java.util.ArrayList<>();
            }
            state = ok ? ConnState.CONNECTED : ConnState.DISCONNECTED;
            return drainWaiters();
        }

        /**
         * Connection lost on attempt {@code gen}: go DISCONNECTED and return the
         * waiters to settle (cleared). Honoured for the current attempt whether it
         * was still CONNECTING or already CONNECTED; a stale generation, or an
         * already-DISCONNECTED state, is ignored and drains nothing.
         */
        synchronized java.util.List<W> disconnected(long gen) {
            if (gen != generation || state == ConnState.DISCONNECTED) {
                return new java.util.ArrayList<>();
            }
            state = ConnState.DISCONNECTED;
            return drainWaiters();
        }

        private java.util.List<W> drainWaiters() {
            java.util.List<W> drained = new java.util.ArrayList<>(waiters);
            waiters.clear();
            return drained;
        }

        synchronized ConnState state() {
            return state;
        }

        synchronized int waiterCount() {
            return waiters.size();
        }

        synchronized long generation() {
            return generation;
        }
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
