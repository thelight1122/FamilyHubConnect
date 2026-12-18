package online.familyhubconnect.app;

import android.os.Bundle;
import android.webkit.CookieManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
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
