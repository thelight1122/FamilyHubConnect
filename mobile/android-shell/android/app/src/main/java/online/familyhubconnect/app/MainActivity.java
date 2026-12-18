package online.familyhubconnect.app;

import android.os.Bundle;
import android.webkit.CookieManager;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // The shell has no App plugin to handle Android Back. Preserve the web
        // app's navigation history before delegating a root Back to Android.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView().canGoBack()) {
                    getBridge().getWebView().goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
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
