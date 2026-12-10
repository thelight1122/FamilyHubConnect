package online.familyhubconnect.app;

import androidx.annotation.NonNull;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.List;

/**
 * FamilyHubBilling — the thin native half of the Play Billing bridge.
 *
 * Design (see mobile/android-shell/BILLING-BRIDGE-PLAN.md):
 *  - This plugin NEVER touches the Family Hub session cookie and stores no
 *    account tokens. The web app (which holds the first-party __Host- cookie
 *    inside the WebView) calls the server contract v0.1 endpoints itself:
 *      POST /api/family/billing/play/launch   -> { ref, productId, basePlanId, offerId? }
 *      POST /api/family/billing/play/verify    (purchaseToken)
 *      GET  /api/family/billing                (entitlement)
 *  - This plugin only drives the Google Play Billing Library: connect, read
 *    subscription offer details (including pricing phases), launch the purchase
 *    UI tagged with the server's launch `ref` (obfuscatedAccountId), and surface
 *    the resulting purchaseToken(s) back to the web app, which hands each to
 *    .../verify.
 *  - Acknowledgement of the purchase is the SERVER's job (it acknowledges via
 *    the Google Play Developer API in play/verify and play/reconcile), so this
 *    plugin does not acknowledge, and the server always verifies before granting
 *    entitlement. A resolved purchase()/queryPurchases()/purchaseUpdated payload
 *    is NEVER proof of entitlement on its own.
 *
 * Native review remediation (Codex 20261210, scaffold 34178be):
 *  - N002: the single in-flight purchase() slot is reserved SYNCHRONOUSLY at
 *    method entry (before any async connection/query), so two taps cannot both
 *    pass the check. The reservation becomes resolvable ONLY once its billing
 *    flow has actually launched (a "launched" phase), and the GLOBAL
 *    onPurchasesUpdated listener resolves it only when an update actually
 *    correlates to the reserved product — otherwise the update is unrelated and
 *    the reservation is left intact. Connection setup uses an explicit CONNECTING
 *    state with queued waiters, so concurrent callers never start competing Play
 *    connections. The pure decisions live in {@link FamilyHubBillingLogic} and
 *    are unit-tested in FamilyHubBillingLogicTest. (This corrects the two
 *    callback-interleaving defects Codex reproduced against 0a5f84b.)
 *  - N003: purchase updates are delivered as a 'purchaseUpdated' EVENT,
 *    independent of the one-shot purchase() promise, and current purchases are
 *    re-queried and emitted on connection and on resume. So a later PENDING ->
 *    PURCHASED transition, or a completion that happened while the app was
 *    backgrounded/killed, is not lost.
 *  - N004: getSubscriptions returns ordered pricing phases so the web app can
 *    show real offer terms before launch.
 *
 * Scope decision (Codex note): this bridge supports standard auto-renewing
 * subscriptions only. enablePendingPurchases(enableOneTimeProducts) satisfies the
 * Billing Library's pending-purchase requirement; PREPAID subscription plans are
 * explicitly OUT OF SCOPE here (enablePrepaidPlans is not set) until the server
 * contract covers them.
 *
 * STATUS: compiles against the Billing Library and registers at runtime on a
 * device (N001 verified on-device 2026-12-10). The purchase and purchaseUpdated
 * flows (N002/N003 runtime) still require a signed build on a Play
 * internal-testing track with a licensed tester; they are not yet exercised
 * end-to-end. Requires `com.android.billingclient:billing:7.1.1` (added in
 * app/build.gradle) and the com.android.vending.BILLING permission.
 */
@CapacitorPlugin(name = "FamilyHubBilling")
public class FamilyHubBillingPlugin extends Plugin {

    private BillingClient billingClient;

    /** Connection lifecycle + queued waiters, guarded by `this` (N002). */
    private FamilyHubBillingLogic.ConnState connState = FamilyHubBillingLogic.ConnState.DISCONNECTED;
    private final List<ConnectCallback> connectWaiters = new ArrayList<>();

    /** Guards the single in-flight purchase() reservation (N002). */
    private final Object purchaseLock = new Object();

    /** The in-flight purchase() reservation, resolved from onPurchasesUpdated. */
    private PendingPurchase pending;

    /**
     * A reserved purchase() call plus the correlation needed to recognise ITS
     * update among the global onPurchasesUpdated stream. `launched` turns true
     * only after launchBillingFlow succeeds — before that, any update is unrelated.
     */
    private static final class PendingPurchase {
        final PluginCall call;
        final String productId;
        boolean launched;

        PendingPurchase(PluginCall call, String productId) {
            this.call = call;
            this.productId = productId;
        }
    }

    private final PurchasesUpdatedListener purchasesUpdatedListener = (result, purchases) -> {
        int code = result.getResponseCode();
        boolean isOk = code == BillingClient.BillingResponseCode.OK;
        boolean isCancel = code == BillingClient.BillingResponseCode.USER_CANCELED;

        // Snapshot the reservation and reduce the SDK purchases to product-id
        // lists so the correlation decision is pure and testable.
        PendingPurchase snap;
        synchronized (purchaseLock) {
            snap = pending;
        }
        List<List<String>> productsPerPurchase = null;
        if (purchases != null) {
            productsPerPurchase = new ArrayList<>();
            for (Purchase p : purchases) {
                productsPerPurchase.add(p.getProducts());
            }
        }
        FamilyHubBillingLogic.UpdateDecision decision = FamilyHubBillingLogic.decidePending(
            isOk, isCancel, productsPerPurchase,
            snap != null ? snap.productId : null,
            snap != null && snap.launched);

        // 1. Resolve the one-shot purchase() promise ONLY when the update belongs
        //    to the launched reservation. An unrelated or pre-launch update leaves
        //    the reservation intact (the real update arrives later).
        PluginCall call = null;
        if (decision.action != FamilyHubBillingLogic.PendingAction.NONE) {
            synchronized (purchaseLock) {
                if (pending == snap && pending != null) {
                    call = pending.call;
                    pending = null;
                }
            }
        }
        if (call != null) {
            switch (decision.action) {
                case RESOLVE_CANCELLED: {
                    JSObject ret = new JSObject();
                    ret.put("cancelled", true);
                    call.resolve(ret);
                    break;
                }
                case REJECT_FAILED:
                    call.reject("purchase_failed", String.valueOf(code));
                    break;
                case RESOLVE_SUCCESS: {
                    Purchase purchase = purchases.get(decision.purchaseIndex);
                    JSObject ret = new JSObject();
                    ret.put("cancelled", false);
                    ret.put("purchaseToken", purchase.getPurchaseToken());
                    ret.put("acknowledged", purchase.isAcknowledged());
                    ret.put("productId", purchase.getProducts().get(0));
                    ret.put("state", purchase.getPurchaseState()); // 1 PURCHASED, 2 PENDING
                    call.resolve(ret);
                    break;
                }
                default:
                    break;
            }
        }

        // 2. Independently of any waiting promise, emit every purchase as an event
        //    (N003) so later updates and background completions reach the web app,
        //    which verifies each token with the server before entitlement.
        if (isOk && purchases != null) {
            for (Purchase purchase : purchases) {
                emitPurchase(purchase);
            }
        }
    };

    @Override
    public void load() {
        billingClient = BillingClient.newBuilder(getContext())
            .enablePendingPurchases(
                PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .setListener(purchasesUpdatedListener)
            .build();
    }

    /** Recover purchases that completed while the app was away (N003). */
    @Override
    protected void handleOnResume() {
        emitCurrentPurchases();
    }

    /**
     * Resolves { available, subscriptionsSupported?, reason? }. NOTE: available
     * means only that a Billing connection was established on this device; it is
     * NOT a statement about purchase eligibility or entitlement (Codex note).
     * subscriptionsSupported reports whether the SUBSCRIPTIONS feature is usable.
     */
    @PluginMethod
    public void isAvailable(PluginCall call) {
        ensureConnected(new ConnectCallback() {
            @Override
            public void onReady() {
                boolean subs = billingClient.isFeatureSupported(
                    BillingClient.FeatureType.SUBSCRIPTIONS)
                    .getResponseCode() == BillingClient.BillingResponseCode.OK;
                JSObject ret = new JSObject();
                ret.put("available", true);
                ret.put("subscriptionsSupported", subs);
                call.resolve(ret);
            }

            @Override
            public void onError(String code) {
                JSObject ret = new JSObject();
                ret.put("available", false);
                ret.put("reason", code);
                call.resolve(ret);
            }
        });
    }

    /**
     * getSubscriptions({ productIds: string[] }) -> { products: [{ productId,
     * offers: [{ basePlanId, offerId, offerToken, pricingPhases: [{ formattedPrice,
     * priceAmountMicros, priceCurrencyCode, billingPeriod, billingCycleCount,
     * recurrenceMode }] }] }] }. The web app passes the productIds the server
     * advertises, shows the pricing phases, and uses the returned offerToken when
     * calling purchase().
     */
    @PluginMethod
    public void getSubscriptions(PluginCall call) {
        JSArray productIds = call.getArray("productIds");
        if (productIds == null || productIds.length() == 0) {
            call.reject("missing_productIds");
            return;
        }
        final List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        try {
            for (int i = 0; i < productIds.length(); i++) {
                products.add(QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(productIds.getString(i))
                    .setProductType(BillingClient.ProductType.SUBS)
                    .build());
            }
        } catch (JSONException e) {
            call.reject("bad_productIds", e);
            return;
        }
        ensureConnected(new ConnectCallback() {
            @Override
            public void onReady() {
                QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                    .setProductList(products)
                    .build();
                billingClient.queryProductDetailsAsync(params, (result, productDetailsList) -> {
                    if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        call.reject("query_failed", String.valueOf(result.getResponseCode()));
                        return;
                    }
                    JSArray out = new JSArray();
                    for (ProductDetails pd : productDetailsList) {
                        JSObject p = new JSObject();
                        p.put("productId", pd.getProductId());
                        JSArray offers = new JSArray();
                        List<ProductDetails.SubscriptionOfferDetails> offerDetails =
                            pd.getSubscriptionOfferDetails();
                        if (offerDetails != null) {
                            for (ProductDetails.SubscriptionOfferDetails o : offerDetails) {
                                JSObject offer = new JSObject();
                                offer.put("basePlanId", o.getBasePlanId());
                                offer.put("offerId", o.getOfferId());
                                offer.put("offerToken", o.getOfferToken());
                                offer.put("pricingPhases", pricingPhasesJson(o));
                                offers.put(offer);
                            }
                        }
                        p.put("offers", offers);
                        out.put(p);
                    }
                    JSObject ret = new JSObject();
                    ret.put("products", out);
                    call.resolve(ret);
                });
            }

            @Override
            public void onError(String code) {
                call.reject("not_connected", code);
            }
        });
    }

    /** Ordered pricing phases of one subscription offer (N004). */
    private JSArray pricingPhasesJson(ProductDetails.SubscriptionOfferDetails offer) {
        JSArray phases = new JSArray();
        ProductDetails.PricingPhases pp = offer.getPricingPhases();
        if (pp != null) {
            for (ProductDetails.PricingPhase ph : pp.getPricingPhaseList()) {
                JSObject phase = new JSObject();
                phase.put("formattedPrice", ph.getFormattedPrice());
                phase.put("priceAmountMicros", ph.getPriceAmountMicros());
                phase.put("priceCurrencyCode", ph.getPriceCurrencyCode());
                phase.put("billingPeriod", ph.getBillingPeriod());
                phase.put("billingCycleCount", ph.getBillingCycleCount());
                phase.put("recurrenceMode", ph.getRecurrenceMode());
                phases.put(phase);
            }
        }
        return phases;
    }

    /**
     * purchase({ productId, offerToken, obfuscatedAccountId }) launches the Play
     * purchase UI. obfuscatedAccountId MUST be the server launch `ref` so the
     * server (and Google's RTDN) can correlate the purchase to the family.
     * Resolves { cancelled, purchaseToken, productId, acknowledged, state } for the
     * immediate outcome; later updates arrive via the 'purchaseUpdated' event.
     */
    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId");
        String offerToken = call.getString("offerToken");
        String ref = call.getString("obfuscatedAccountId");
        if (productId == null || offerToken == null || ref == null) {
            call.reject("missing_params");
            return;
        }
        // N002: reserve the single in-flight slot SYNCHRONOUSLY, before any async
        // connection or product query, so two taps cannot both pass the check. The
        // reservation is NOT yet resolvable — it becomes so only once its flow
        // actually launches (below), which is what keeps an unrelated update from
        // consuming it.
        synchronized (purchaseLock) {
            if (pending != null) {
                call.reject("purchase_in_progress");
                return;
            }
            pending = new PendingPurchase(call, productId);
        }
        ensureConnected(new ConnectCallback() {
            @Override
            public void onReady() {
                // Re-query so we hand launchBillingFlow a fresh ProductDetails.
                QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                    .setProductList(List.of(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(productId)
                        .setProductType(BillingClient.ProductType.SUBS)
                        .build()))
                    .build();
                billingClient.queryProductDetailsAsync(params, (result, list) -> {
                    if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || list.size() != 1) {
                        failPurchase(call, "query_failed", String.valueOf(result.getResponseCode()));
                        return;
                    }
                    ProductDetails pd = list.get(0);
                    // The re-queried product must still carry the chosen offer, or the
                    // token is stale: return a recoverable result (Codex note).
                    if (!offerTokenBelongs(pd, offerToken)) {
                        failPurchase(call, "stale_offer", offerToken);
                        return;
                    }
                    BillingFlowParams.ProductDetailsParams pdp =
                        BillingFlowParams.ProductDetailsParams.newBuilder()
                            .setProductDetails(pd)
                            .setOfferToken(offerToken)
                            .build();
                    BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(List.of(pdp))
                        .setObfuscatedAccountId(ref)
                        .build();
                    BillingResult launch = billingClient.launchBillingFlow(getActivity(), flowParams);
                    if (launch.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        failPurchase(call, "launch_failed", String.valueOf(launch.getResponseCode()));
                        return;
                    }
                    // Ownership: only now, after a real launch, may an onPurchasesUpdated
                    // update resolve this reservation (N002). Flip the phase only if we
                    // still own the slot.
                    synchronized (purchaseLock) {
                        if (pending != null && pending.call == call) {
                            pending.launched = true;
                        }
                    }
                });
            }

            @Override
            public void onError(String code) {
                failPurchase(call, "not_connected", code);
            }
        });
    }

    /** True if the freshly-queried product still offers this offerToken. */
    private boolean offerTokenBelongs(ProductDetails pd, String offerToken) {
        List<ProductDetails.SubscriptionOfferDetails> offers = pd.getSubscriptionOfferDetails();
        if (offers == null) return false;
        for (ProductDetails.SubscriptionOfferDetails o : offers) {
            if (offerToken.equals(o.getOfferToken())) return true;
        }
        return false;
    }

    /** Release the purchase slot, but only if this call still owns it, then reject. */
    private void failPurchase(PluginCall call, String code, String detail) {
        synchronized (purchaseLock) {
            if (pending != null && pending.call == call) {
                pending = null;
            }
        }
        call.reject(code, detail);
    }

    /** Emit one purchase to the web app as a 'purchaseUpdated' event (N003). */
    private void emitPurchase(Purchase purchase) {
        JSObject data = new JSObject();
        data.put("purchaseToken", purchase.getPurchaseToken());
        data.put("acknowledged", purchase.isAcknowledged());
        data.put("state", purchase.getPurchaseState()); // 1 PURCHASED, 2 PENDING
        JSArray prods = new JSArray();
        for (String s : purchase.getProducts()) {
            prods.put(s);
        }
        data.put("products", prods);
        notifyListeners("purchaseUpdated", data);
    }

    /** Query current subscription purchases and emit each as an event (N003). */
    private void emitCurrentPurchases() {
        if (billingClient == null) {
            return;
        }
        ensureConnected(new ConnectCallback() {
            @Override
            public void onReady() {
                billingClient.queryPurchasesAsync(
                    QueryPurchasesParams.newBuilder()
                        .setProductType(BillingClient.ProductType.SUBS).build(),
                    (result, purchases) -> {
                        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                            for (Purchase purchase : purchases) {
                                emitPurchase(purchase);
                            }
                        }
                    });
            }

            @Override
            public void onError(String code) {
                // Transient: nothing to emit; a later resume/connection retries.
            }
        });
    }

    /**
     * queryPurchases() -> { purchases: [{ productId, purchaseToken, acknowledged,
     * state }] } for restore: the web app re-posts each purchaseToken to .../verify.
     */
    @PluginMethod
    public void queryPurchases(PluginCall call) {
        ensureConnected(new ConnectCallback() {
            @Override
            public void onReady() {
                billingClient.queryPurchasesAsync(
                    QueryPurchasesParams.newBuilder()
                        .setProductType(BillingClient.ProductType.SUBS).build(),
                    (result, purchases) -> {
                        if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                            call.reject("query_failed", String.valueOf(result.getResponseCode()));
                            return;
                        }
                        JSArray out = new JSArray();
                        for (Purchase purchase : purchases) {
                            JSObject p = new JSObject();
                            p.put("productId", purchase.getProducts().isEmpty()
                                ? "" : purchase.getProducts().get(0));
                            p.put("purchaseToken", purchase.getPurchaseToken());
                            p.put("acknowledged", purchase.isAcknowledged());
                            p.put("state", purchase.getPurchaseState());
                            out.put(p);
                        }
                        JSObject ret = new JSObject();
                        ret.put("purchases", out);
                        call.resolve(ret);
                    });
            }

            @Override
            public void onError(String code) {
                call.reject("not_connected", code);
            }
        });
    }

    private interface ConnectCallback {
        void onReady();
        void onError(String code);
    }

    /**
     * Ensure a single shared Play Billing connection, with an explicit CONNECTING
     * state and queued waiters so concurrent callers never start competing
     * connections (N002). The admission decision is pure
     * ({@link FamilyHubBillingLogic#connectGate}); callbacks run OUTSIDE the lock.
     */
    private void ensureConnected(@NonNull ConnectCallback cb) {
        boolean readyNow = false;
        synchronized (this) {
            FamilyHubBillingLogic.ConnectGate gate =
                FamilyHubBillingLogic.connectGate(connState, billingClient.isReady());
            switch (gate) {
                case READY_NOW:
                    readyNow = true;
                    break;
                case QUEUE:
                    // A connection attempt is already in flight; just wait for it.
                    connectWaiters.add(cb);
                    return;
                case START_NOW:
                default:
                    connectWaiters.add(cb);
                    connState = FamilyHubBillingLogic.ConnState.CONNECTING;
                    billingClient.startConnection(new BillingClientStateListener() {
                        @Override
                        public void onBillingSetupFinished(@NonNull BillingResult result) {
                            boolean ok = result.getResponseCode()
                                == BillingClient.BillingResponseCode.OK;
                            List<ConnectCallback> toNotify;
                            synchronized (FamilyHubBillingPlugin.this) {
                                connState = ok
                                    ? FamilyHubBillingLogic.ConnState.CONNECTED
                                    : FamilyHubBillingLogic.ConnState.DISCONNECTED;
                                toNotify = new ArrayList<>(connectWaiters);
                                connectWaiters.clear();
                            }
                            String code = String.valueOf(result.getResponseCode());
                            for (ConnectCallback w : toNotify) {
                                if (ok) {
                                    w.onReady();
                                } else {
                                    w.onError(code);
                                }
                            }
                        }

                        @Override
                        public void onBillingServiceDisconnected() {
                            synchronized (FamilyHubBillingPlugin.this) {
                                connState = FamilyHubBillingLogic.ConnState.DISCONNECTED;
                            }
                        }
                    });
                    return;
            }
        }
        if (readyNow) {
            cb.onReady();
        }
    }
}
