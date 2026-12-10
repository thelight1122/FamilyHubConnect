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
 *    subscription offer details, launch the purchase UI tagged with the
 *    server's launch `ref` (obfuscatedAccountId), and report the resulting
 *    purchaseToken back to the web app, which hands it to .../verify.
 *  - Acknowledgement of the purchase is the SERVER's job (it acknowledges via
 *    the Google Play Developer API in play/verify and play/reconcile), so this
 *    plugin does not acknowledge.
 *
 * STATUS: scaffold. NOT yet compiled against the Billing Library or run on a
 * device. Requires `com.android.billingclient:billing` on the classpath (added
 * in app/build.gradle) and the com.android.vending.BILLING permission.
 */
@CapacitorPlugin(name = "FamilyHubBilling")
public class FamilyHubBillingPlugin extends Plugin {

    private BillingClient billingClient;
    private boolean connected = false;

    /** The in-flight purchase() call, resolved from onPurchasesUpdated. */
    private PluginCall pendingPurchase;

    private final PurchasesUpdatedListener purchasesUpdatedListener = (result, purchases) -> {
        PluginCall call = pendingPurchase;
        pendingPurchase = null;
        if (call == null) {
            return;
        }
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        if (code != BillingClient.BillingResponseCode.OK || purchases == null || purchases.isEmpty()) {
            call.reject("purchase_failed", String.valueOf(code));
            return;
        }
        // The contract requires exactly one product per purchase.
        Purchase purchase = purchases.get(0);
        JSObject ret = new JSObject();
        ret.put("cancelled", false);
        ret.put("purchaseToken", purchase.getPurchaseToken());
        ret.put("acknowledged", purchase.isAcknowledged());
        ret.put("productId", purchase.getProducts().isEmpty() ? "" : purchase.getProducts().get(0));
        ret.put("state", purchase.getPurchaseState()); // 1 PURCHASED, 2 PENDING
        call.resolve(ret);
    };

    @Override
    public void load() {
        billingClient = BillingClient.newBuilder(getContext())
            .enablePendingPurchases(
                PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .setListener(purchasesUpdatedListener)
            .build();
    }

    /** Resolves { available: true } once a Billing connection is established. */
    @PluginMethod
    public void isAvailable(PluginCall call) {
        ensureConnected(new ConnectCallback() {
            @Override
            public void onReady() {
                JSObject ret = new JSObject();
                ret.put("available", true);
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
     * offers: [{ basePlanId, offerId, offerToken, pricingPhases }] }] }.
     * The web app passes the productIds the server advertises, and uses the
     * returned offerToken when calling purchase().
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

    /**
     * purchase({ productId, offerToken, obfuscatedAccountId }) launches the Play
     * purchase UI. obfuscatedAccountId MUST be the server launch `ref` so the
     * server (and Google's RTDN) can correlate the purchase to the family.
     * Resolves { cancelled, purchaseToken, productId, acknowledged, state }.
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
        if (pendingPurchase != null) {
            call.reject("purchase_in_progress");
            return;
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
                    if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || list.isEmpty()) {
                        call.reject("query_failed", String.valueOf(result.getResponseCode()));
                        return;
                    }
                    BillingFlowParams.ProductDetailsParams pdp =
                        BillingFlowParams.ProductDetailsParams.newBuilder()
                            .setProductDetails(list.get(0))
                            .setOfferToken(offerToken)
                            .build();
                    BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(List.of(pdp))
                        .setObfuscatedAccountId(ref)
                        .build();
                    pendingPurchase = call;
                    BillingResult launch = billingClient.launchBillingFlow(getActivity(), flowParams);
                    if (launch.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        pendingPurchase = null;
                        call.reject("launch_failed", String.valueOf(launch.getResponseCode()));
                    }
                });
            }

            @Override
            public void onError(String code) {
                call.reject("not_connected", code);
            }
        });
    }

    /**
     * queryPurchases() -> { purchases: [{ productId, purchaseToken, acknowledged
     * }] } for restore: the web app re-posts each purchaseToken to .../verify.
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

    private void ensureConnected(@NonNull ConnectCallback cb) {
        if (connected && billingClient.isReady()) {
            cb.onReady();
            return;
        }
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult result) {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    connected = true;
                    cb.onReady();
                } else {
                    connected = false;
                    cb.onError(String.valueOf(result.getResponseCode()));
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                connected = false;
            }
        });
    }
}
