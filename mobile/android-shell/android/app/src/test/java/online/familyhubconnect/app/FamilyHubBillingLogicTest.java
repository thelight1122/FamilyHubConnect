package online.familyhubconnect.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.Test;

import online.familyhubconnect.app.FamilyHubBillingLogic.ConnState;
import online.familyhubconnect.app.FamilyHubBillingLogic.Connection;
import online.familyhubconnect.app.FamilyHubBillingLogic.ConnectGate;
import online.familyhubconnect.app.FamilyHubBillingLogic.PendingAction;
import online.familyhubconnect.app.FamilyHubBillingLogic.UpdateDecision;

/**
 * Regressions for the two N002 callback-interleaving defects Codex reproduced
 * against commit 0a5f84b (exchange from-codex 2026-12-10T0827Z). These test the
 * EXACT decision methods the plugin calls ({@link FamilyHubBillingLogic}), so
 * they cannot drift from the shipped behaviour. Pure JVM; no device or Play.
 */
public class FamilyHubBillingLogicTest {

    private static final String REF = "family_premium_monthly";

    // --- Defect 1: connection admission -----------------------------------

    /**
     * Two callers arriving before either setup callback completes must NOT both
     * start a connection: the first starts, the second queues. (The old code
     * called startConnection twice.)
     */
    @Test
    public void secondCallerWhileConnectingQueuesInsteadOfStarting() {
        assertEquals(ConnectGate.START_NOW,
            FamilyHubBillingLogic.connectGate(ConnState.DISCONNECTED, false));
        assertEquals(ConnectGate.QUEUE,
            FamilyHubBillingLogic.connectGate(ConnState.CONNECTING, false));
    }

    /** When already connected and ready, a caller runs immediately. */
    @Test
    public void connectedAndReadyRunsImmediately() {
        assertEquals(ConnectGate.READY_NOW,
            FamilyHubBillingLogic.connectGate(ConnState.CONNECTED, true));
    }

    /** CONNECTED flag but the client dropped underneath => reconnect, don't assume ready. */
    @Test
    public void connectedButClientNotReadyReconnects() {
        assertEquals(ConnectGate.START_NOW,
            FamilyHubBillingLogic.connectGate(ConnState.CONNECTED, false));
    }

    // --- Defect 2: purchase-update correlation ----------------------------

    /**
     * An unrelated purchase update delivered while a reservation is set but its
     * flow has NOT launched must leave the reservation untouched. (The old code
     * resolved the waiting call with the unrelated product and cleared its slot.)
     */
    @Test
    public void unrelatedUpdateBeforeLaunchLeavesReservation() {
        UpdateDecision d = FamilyHubBillingLogic.decidePending(
            true, false, oneProduct("unrelated_product"), REF, /*launched=*/ false);
        assertEquals(PendingAction.NONE, d.action);
    }

    /**
     * Even after launch, an OK update whose product does not match the reserved
     * product is someone else's and must not resolve our call.
     */
    @Test
    public void unrelatedProductAfterLaunchLeavesReservation() {
        UpdateDecision d = FamilyHubBillingLogic.decidePending(
            true, false, oneProduct("some_other_sub"), REF, /*launched=*/ true);
        assertEquals(PendingAction.NONE, d.action);
    }

    /** The correlated purchase for a launched reservation resolves it, at the right index. */
    @Test
    public void correlatedUpdateAfterLaunchResolves() {
        List<List<String>> purchases = new ArrayList<>();
        purchases.add(Arrays.asList("some_other_sub"));
        purchases.add(Arrays.asList(REF));
        UpdateDecision d = FamilyHubBillingLogic.decidePending(
            true, false, purchases, REF, /*launched=*/ true);
        assertEquals(PendingAction.RESOLVE_SUCCESS, d.action);
        assertEquals(1, d.purchaseIndex);
    }

    /** A user cancel of the launched flow resolves the reservation as cancelled. */
    @Test
    public void cancelAfterLaunchResolvesCancelled() {
        UpdateDecision d = FamilyHubBillingLogic.decidePending(
            false, true, null, REF, /*launched=*/ true);
        assertEquals(PendingAction.RESOLVE_CANCELLED, d.action);
    }

    /** A cancel BEFORE launch cannot be ours, so it leaves the reservation. */
    @Test
    public void cancelBeforeLaunchLeavesReservation() {
        UpdateDecision d = FamilyHubBillingLogic.decidePending(
            false, true, null, REF, /*launched=*/ false);
        assertEquals(PendingAction.NONE, d.action);
    }

    /** A definite error outcome for the launched flow rejects the waiting call. */
    @Test
    public void errorAfterLaunchRejects() {
        UpdateDecision d = FamilyHubBillingLogic.decidePending(
            false, false, null, REF, /*launched=*/ true);
        assertEquals(PendingAction.REJECT_FAILED, d.action);
    }

    // --- Connection state machine (N002 serialized setup + N002-R1 disconnect
    //     + N002-R2 generation-scoped callbacks) ------------------------------

    /** Second caller queues instead of starting a second connection; setup drains both. */
    @Test
    public void connectionSerializesSetupAndDrainsOnSuccess() {
        Connection<String> c = new Connection<>();
        Connection.Admission a = c.request("a", false);
        assertEquals(ConnectGate.START_NOW, a.gate);
        assertEquals(ConnState.CONNECTING, c.state());
        assertEquals(ConnectGate.QUEUE, c.request("b", false).gate);
        assertEquals(2, c.waiterCount());

        assertEquals(Arrays.asList("a", "b"), c.setupFinished(a.generation, true));
        assertEquals(ConnState.CONNECTED, c.state());
        assertEquals(0, c.waiterCount());

        // Connected + ready: next caller runs immediately, nothing queued.
        assertEquals(ConnectGate.READY_NOW, c.request("c", true).gate);
        assertEquals(0, c.waiterCount());
    }

    /** A setup failure settles the queued waiters and returns to DISCONNECTED. */
    @Test
    public void connectionSetupFailureSettlesWaiters() {
        Connection<String> c = new Connection<>();
        Connection.Admission a = c.request("a", false);
        assertEquals(Arrays.asList("a"), c.setupFinished(a.generation, false));
        assertEquals(ConnState.DISCONNECTED, c.state());
    }

    /** N002-R1: a disconnect during setup settles every queued waiter (no stranding). */
    @Test
    public void connectionDisconnectDuringSetupSettlesWaiters() {
        Connection<String> c = new Connection<>();
        Connection.Admission a = c.request("a", false);
        c.request("b", false);
        assertEquals(Arrays.asList("a", "b"), c.disconnected(a.generation));
        assertEquals(ConnState.DISCONNECTED, c.state());
        assertEquals(0, c.waiterCount());
    }

    /** After a disconnect, the next caller starts a fresh connection (reconnect). */
    @Test
    public void connectionReconnectsAfterDisconnect() {
        Connection<String> c = new Connection<>();
        Connection.Admission a = c.request("a", false);
        c.disconnected(a.generation);
        assertEquals(ConnectGate.START_NOW, c.request("b", false).gate);
        assertEquals(ConnState.CONNECTING, c.state());
    }

    /** A stale setup callback arriving after a disconnect settles nobody twice. */
    @Test
    public void connectionStaleSetupAfterDisconnectSettlesNothing() {
        Connection<String> c = new Connection<>();
        Connection.Admission a = c.request("a", false);
        assertEquals(Arrays.asList("a"), c.disconnected(a.generation));
        // Late onBillingSetupFinished for the lost attempt: no waiters remain.
        assertEquals(0, c.setupFinished(a.generation, true).size());
    }

    /**
     * N002-R2: a delayed setup/disconnect callback from a SUPERSEDED attempt must
     * never settle, or change the state of, a newer attempt's waiters.
     */
    @Test
    public void connectionStaleCallbackCannotTouchNewerAttempt() {
        Connection<String> c = new Connection<>();
        // attempt 0: A queued, then the service drops -> A settled, attempt closed.
        Connection.Admission a0 = c.request("A", false);
        assertEquals(ConnectGate.START_NOW, a0.gate);
        assertEquals(Arrays.asList("A"), c.disconnected(a0.generation));

        // attempt 1: B starts a fresh connection with a NEW generation.
        Connection.Admission a1 = c.request("B", false);
        assertEquals(ConnectGate.START_NOW, a1.gate);
        assertNotEquals(a0.generation, a1.generation);
        assertEquals(ConnState.CONNECTING, c.state());

        // A delayed setupFinished(OK) from attempt 0 must NOT drain B or connect.
        assertEquals(0, c.setupFinished(a0.generation, true).size());
        assertEquals(ConnState.CONNECTING, c.state());
        assertEquals(1, c.waiterCount());

        // attempt 1's own setup drains B.
        assertEquals(Arrays.asList("B"), c.setupFinished(a1.generation, true));
        assertEquals(ConnState.CONNECTED, c.state());

        // A stale disconnect from attempt 0 must not disturb connected attempt 1.
        assertEquals(0, c.disconnected(a0.generation).size());
        assertEquals(ConnState.CONNECTED, c.state());
    }

    private static List<List<String>> oneProduct(String productId) {
        List<List<String>> out = new ArrayList<>();
        out.add(Arrays.asList(productId));
        return out;
    }
}
