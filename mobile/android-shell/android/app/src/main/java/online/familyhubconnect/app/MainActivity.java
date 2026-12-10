package online.familyhubconnect.app;

import android.os.Bundle;
import android.webkit.CookieManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // N001 fix (Codex native review of 34178be): explicit local registration
        // of the app-module plugin. Capacitor requires registerPlugin(...) to run
        // BEFORE super.onCreate(); a JS-side registerPlugin alone cannot register
        // the Android class, so without this the FamilyHubBilling bridge is never
        // actually wired up. FamilyHubBillingPlugin is in this same package.
        // Still to verify on device: native isPluginAvailable + a real method call
        // from the allowed hosted origin (requires a build + device run).
        registerPlugin(FamilyHubBillingPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    // The WebView keeps new cookies in memory and writes them to disk only now
    // and then. Write them whenever the app leaves the screen, so a sign-in (or a
    // sign-out) survives the phone closing the app.
    @Override
    public void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }
}
