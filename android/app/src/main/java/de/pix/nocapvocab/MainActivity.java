package de.pix.nocapvocab;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.widget.TextView;

import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import com.google.androidbrowserhelper.trusted.TwaLauncher;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    private static final Uri HOME = Uri.parse("https://vocapybara.pixer.chatgpt.site/");
    private static final Uri BROWSER_LOOKUP = Uri.parse("https://example.org/");
    private static final String TAG = "VocapybaraLauncher";
    private static final long HANDOFF_TIMEOUT_MS = 3500;

    private View openInBrowserButton;
    private TextView status;
    private TwaLauncher launcher;
    private boolean handedOff;
    private final Runnable fallback = () -> openInBrowser(null);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.launch);
        status = findViewById(R.id.launch_status);
        openInBrowserButton = findViewById(R.id.open_in_browser);
        openInBrowserButton.setOnClickListener(view -> openInBrowser(null));
        if (savedInstanceState == null) {
            openInBrowserButton.post(this::openApp);
        } else {
            status.setText(R.string.launch_browser_option);
        }
    }

    private void openApp() {
        if (isFinishing() || isDestroyed() || handedOff || launcher != null) return;
        Uri url = getLaunchingUrl();
        openInBrowserButton.postDelayed(fallback, HANDOFF_TIMEOUT_MS);
        try {
            launcher = new TwaLauncher(this);
            // Chrome displays its own navigation errors. A browser callback must not crash the app.
            launcher.launch(new TrustedWebActivityIntentBuilder(url), new CustomTabsCallback(),
                    null, () -> handedOff = true,
                    (context, builder, browser, done) -> openInBrowser(browser));
        } catch (ActivityNotFoundException | IllegalStateException | SecurityException error) {
            Log.w(TAG, "App window unavailable: " + error.getClass().getSimpleName());
            openInBrowser(null);
        }
    }

    private void openInBrowser(String preferredBrowser) {
        if (isFinishing() || isDestroyed()) return;
        handedOff = false;
        openInBrowserButton.removeCallbacks(fallback);
        closeLauncher();
        String browser = preferredBrowser != null ? preferredBrowser : findCustomTabsBrowser();
        if (browser != null) {
            CustomTabsIntent tab = new CustomTabsIntent.Builder().build();
            // Explicit package prevents the verified app link from reopening this Activity.
            tab.intent.setPackage(browser);
            try {
                tab.launchUrl(this, getLaunchingUrl());
                handedOff = true;
                return;
            } catch (ActivityNotFoundException | SecurityException error) {
                Log.w(TAG, "Browser tab unavailable: " + error.getClass().getSimpleName());
            }
        }
        status.setText(R.string.launch_unavailable_message);
    }

    private String findCustomTabsBrowser() {
        // A new device may have a browser installed without a default VIEW handler.
        Intent lookup = new Intent(Intent.ACTION_VIEW, BROWSER_LOOKUP)
                .addCategory(Intent.CATEGORY_BROWSABLE);
        List<String> packages = new ArrayList<>();
        for (ResolveInfo match : getPackageManager().queryIntentActivities(
                lookup, PackageManager.MATCH_DEFAULT_ONLY)) {
            String packageName = match.activityInfo.packageName;
            if (!getPackageName().equals(packageName)) packages.add(packageName);
        }
        return CustomTabsClient.getPackageName(this, packages);
    }

    private void closeLauncher() {
        if (launcher != null) {
            launcher.destroy();
            launcher = null;
        }
    }

    @Override
    protected void onPause() {
        openInBrowserButton.removeCallbacks(fallback);
        super.onPause();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (handedOff && !isChangingConfigurations()) finish();
    }

    @Override
    protected void onDestroy() {
        closeLauncher();
        super.onDestroy();
    }

    private Uri getLaunchingUrl() {
        Uri requested = getIntent().getData();
        if (requested != null && HOME.getScheme().equals(requested.getScheme())
                && HOME.getHost().equals(requested.getHost())
                && (requested.getPort() == -1 || requested.getPort() == 443)
                && requested.getUserInfo() == null) {
            return requested;
        }
        return HOME;
    }
}
