package de.pix.nocapvocab.lernen;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class LearnActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + ASSET_HOST + "/index.html";

    private FrameLayout frame;
    private WebView learner;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(16, 16, 34));
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            }
            return insets;
        });
        setContentView(frame);

        try {
            learner = new WebView(this);
            WebSettings settings = learner.getSettings();
            // JavaScript and local storage are only used by the lesson assets in this APK.
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setBlockNetworkLoads(true);
            settings.setGeolocationEnabled(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            learner.setWebViewClient(new AssetClient());
            frame.addView(learner, new FrameLayout.LayoutParams(-1, -1));
            learner.loadUrl(HOME);
        } catch (RuntimeException exception) {
            showUnavailable();
        }
    }

    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && ASSET_HOST.equals(uri.getHost())
                && uri.getPort() == -1 && uri.getUserInfo() == null;
    }

    private WebResourceResponse openAsset(Uri uri) {
        if (!isLocal(uri)) return response(403, "Forbidden", "");
        String path = uri.getPath();
        if ("/api/account".equals(path)) return response(401, "Unauthorized", "{\"authenticated\":false}");
        if (path == null || path.equals("/")) path = "/index.html";
        if (!path.matches("/[A-Za-z0-9_.-]+") || path.contains("..")) return response(404, "Not Found", "");

        String type;
        if (path.endsWith(".html")) type = "text/html";
        else if (path.endsWith(".js")) type = "text/javascript";
        else if (path.endsWith(".css")) type = "text/css";
        else if (path.endsWith(".webp")) type = "image/webp";
        else if (path.endsWith(".png")) type = "image/png";
        else if (path.endsWith(".svg")) type = "image/svg+xml";
        else if (path.endsWith(".ttf")) type = "font/ttf";
        else if (path.endsWith(".webmanifest")) type = "application/manifest+json";
        else if (path.endsWith(".txt")) type = "text/plain";
        else return response(404, "Not Found", "");

        try {
            InputStream stream = getAssets().open(path.substring(1));
            return new WebResourceResponse(type, "UTF-8", stream);
        } catch (IOException exception) {
            return response(404, "Not Found", "");
        }
    }

    private static WebResourceResponse response(int status, String reason, String body) {
        return new WebResourceResponse("application/json", "UTF-8", status, reason, java.util.Collections.emptyMap(),
                new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }

    private void showUnavailable() {
        releaseWebView();
        TextView message = new TextView(this);
        message.setText(R.string.learner_webview_unavailable);
        message.setTextColor(Color.WHITE);
        message.setTextSize(17);
        message.setGravity(Gravity.CENTER);
        int padding = (int) (24 * getResources().getDisplayMetrics().density);
        message.setPadding(padding, padding, padding, padding);
        frame.addView(message, new FrameLayout.LayoutParams(-1, -1));
    }

    private void releaseWebView() {
        if (learner == null) return;
        frame.removeView(learner);
        learner.destroy();
        learner = null;
    }

    @Override
    protected void onDestroy() {
        releaseWebView();
        super.onDestroy();
    }

    private final class AssetClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            return !isLocal(url) || !(String.valueOf(url.getPath()).equals("/index.html")
                    || String.valueOf(url.getPath()).equals("/"));
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (!"GET".equals(request.getMethod())) return response(405, "Method Not Allowed", "");
            return openAsset(request.getUrl());
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            showUnavailable();
            return true;
        }
    }
}
