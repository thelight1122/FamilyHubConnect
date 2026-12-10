package online.familyhubconnect.app;

import static org.junit.Assert.assertEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.Test;

import online.familyhubconnect.app.FamilyHubBillingLogic.ConnState;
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

    private static List<List<String>> oneProduct(String productId) {
        List<List<String>> out = new ArrayList<>();
        out.add(Arrays.asList(productId));
        return out;
    }
}
