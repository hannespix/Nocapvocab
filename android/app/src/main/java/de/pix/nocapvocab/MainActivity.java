package de.pix.nocapvocab;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import android.util.Log;
import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Keep inbound test/challenge links on our verified HTTPS origin. */
public class MainActivity extends LauncherActivity {
    private static final String ORIGIN = "https://nocapvocab.pixer.chatgpt.site/";
    private static final String TAG = "NoCapVocabLauncher";

    @Override
    protected CustomTabsCallback getCustomTabsCallback() {
        // Let the browser display its own error when a web navigation cannot complete.
        // Browser Helper's default callback throws on the app's main thread.
        return new CustomTabsCallback();
    }

    @Override
    protected void launchTwa() {
        try {
            super.launchTwa();
        } catch (ActivityNotFoundException | SecurityException error) {
            Log.w(TAG, "Browser handoff failed: " + error.getClass().getSimpleName());
            openBrowserTab();
        }
    }

    private void openBrowserTab() {
        String browser = CustomTabsClient.getPackageName(this, null);
        if (browser != null) {
            CustomTabsIntent tab = new CustomTabsIntent.Builder().build();
            // Target the browser so the verified App Link cannot launch us again.
            tab.intent.setPackage(browser);
            try {
                tab.launchUrl(this, getLaunchingUrl());
                finish();
                return;
            } catch (ActivityNotFoundException | SecurityException error) {
                Log.w(TAG, "Custom Tab unavailable: " + error.getClass().getSimpleName());
            }
        }
        new AlertDialog.Builder(this)
                .setTitle(R.string.launch_unavailable_title)
                .setMessage(R.string.launch_unavailable_message)
                .setPositiveButton(android.R.string.ok, (dialog, button) -> finish())
                .setOnCancelListener(dialog -> finish())
                .show();
    }

    @Override
    protected Uri getLaunchingUrl() {
        Uri requested = getIntent().getData();
        if (requested != null && "https".equals(requested.getScheme())
                && "nocapvocab.pixer.chatgpt.site".equals(requested.getHost())
                && (requested.getPort() == -1 || requested.getPort() == 443)
                && requested.getUserInfo() == null) {
            return requested;
        }
        return Uri.parse(ORIGIN);
    }
}
