package de.pix.nocapvocab.lernen;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.Comparator;
import java.util.Locale;
import java.util.Set;

public final class LearnActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + ASSET_HOST + "/index.html";
    private static final String SITE_HOST = "vocapybara.pixer.chatgpt.site";
    private static final String SITE = "https://" + SITE_HOST;
    private static final int PICK_FILE = 41;
    private static final int SAVE_DOCUMENT = 42;
    private static final long[] ANSWER_HAPTIC = {0, 18, 25, 30};
    private static final long[] MILESTONE_HAPTIC = {0, 30, 35, 50, 45, 25};

    private FrameLayout frame;
    private WebView learner;
    private ValueCallback<Uri[]> fileResult;
    private Uri cameraUri;
    private File cameraFile;
    private PendingDocument pendingDocument;
    private TextToSpeech speech;
    private OfflineDictation dictation;
    private volatile boolean speechReady;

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
        speech = new TextToSpeech(this, status -> {
            speechReady = status == TextToSpeech.SUCCESS;
            if (speechReady && speech != null) {
                speech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { playbackFinished(id, false); }
                    @Override public void onError(String id) { playbackFinished(id, true); }
                });
            }
        });
        dictation = new OfflineDictation(this, this::dictationResult);
        removeOldPhotos();

        try {
            learner = new WebView(this);
            WebSettings settings = learner.getSettings();
            // Only the packaged assets can navigate or execute scripts in this WebView.
            settings.setJavaScriptEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setGeolocationEnabled(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            learner.addJavascriptInterface(new AndroidActions(), "NoCapVocabAndroid");
            learner.setWebViewClient(new AssetClient());
            learner.setWebChromeClient(new PickerClient());
            frame.addView(learner, new FrameLayout.LayoutParams(-1, -1));
            learner.loadUrl(HOME + linkFragment(getIntent()));
        } catch (RuntimeException exception) {
            showUnavailable();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (learner != null) learner.evaluateJavascript("window.dispatchEvent(new Event('nocapvocab-resume'));", null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String fragment = linkFragment(intent);
        if (learner != null && !fragment.isEmpty()) {
            learner.evaluateJavascript("location.hash=" + JSONObject.quote(fragment), null);
        }
    }

    private static String linkFragment(Intent intent) {
        Uri uri = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || uri == null
                || !"nocapvocab-lernen".equals(uri.getScheme()) || !"open".equals(uri.getHost())) return "";
        String path = uri.getPath();
        if (path == null || !path.matches("/(test|challenge)/[a-f0-9]{32}")) return "";
        return "#" + path.substring(1).replace('/', '=');
    }

    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && ASSET_HOST.equals(uri.getHost())
                && uri.getPort() == -1 && uri.getUserInfo() == null;
    }

    private WebResourceResponse openAsset(Uri uri) {
        String path = uri.getPath();
        if (path == null || path.equals("/")) path = "/index.html";
        if (!path.matches("/(?:vendor/)?[A-Za-z0-9_.-]+") || path.contains("..")) return response(404, "Not Found", "");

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
        finishFilePick(null);
        if (dictation != null) dictation.cancel();
        if (speech != null) speech.shutdown();
        releaseWebView();
        super.onDestroy();
    }

    private void removeOldPhotos() {
        File[] files = new File(getCacheDir(), "camera").listFiles();
        if (files == null) return;
        long threshold = System.currentTimeMillis() - 86400000;
        for (File file : files) if (file.lastModified() < threshold) file.delete();
    }

    private void finishFilePick(Uri selected) {
        if (cameraFile != null && selected == null) cameraFile.delete();
        if (cameraUri != null) {
            revokeUriPermission(cameraUri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        }
        cameraFile = null;
        cameraUri = null;
        ValueCallback<Uri[]> callback = fileResult;
        fileResult = null;
        if (callback != null) callback.onReceiveValue(selected == null ? null : new Uri[]{selected});
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_FILE) {
            Uri selected = null;
            if (result == RESULT_OK) {
                if (cameraUri != null && cameraFile.length() > 0) selected = cameraUri;
                else if (cameraUri == null && data != null) {
                    Uri picked = data.getData();
                    if (picked != null && "content".equals(picked.getScheme())
                            && hasExternalUriPermission(picked, Intent.FLAG_GRANT_READ_URI_PERMISSION)) selected = picked;
                }
            }
            finishFilePick(selected);
        } else if (request == SAVE_DOCUMENT) {
            PendingDocument document = pendingDocument;
            pendingDocument = null;
            if (result == RESULT_OK && data != null && data.getData() != null && document != null) {
                Uri destination = data.getData();
                if (!"content".equals(destination.getScheme())
                        || !hasExternalUriPermission(destination, Intent.FLAG_GRANT_WRITE_URI_PERMISSION)) return;
                new Thread(() -> saveDocument(destination, document), "vocabulary-export").start();
            }
        }
    }

    private boolean hasExternalUriPermission(Uri uri, int flag) {
        return !String.valueOf(uri.getAuthority()).startsWith(getPackageName())
                && checkUriPermission(uri, android.os.Process.myPid(), android.os.Process.myUid(), flag)
                    == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] result) {
        super.onRequestPermissionsResult(request, permissions, result);
        if (dictation != null) dictation.permissionResult(request, result);
    }

    private void dictationResult(int id, String status, String text) {
        if (learner == null) return;
        try {
            String value = new JSONObject().put("id", id).put("status", status).put("text", text).toString();
            learner.evaluateJavascript("window.dispatchEvent(new CustomEvent('nocapvocab-speech',{detail:JSON.parse("
                    + JSONObject.quote(value) + ")}));", null);
        } catch (JSONException ignored) {
            // No result is sent if the Android provider returns unusable text.
        }
    }

    private record PendingDocument(byte[] bytes, int savedMessage, int failedMessage) {}

    private void chooseDocumentDestination(String filename, String type, PendingDocument document) {
        runOnUiThread(() -> {
            if (pendingDocument != null) return;
            pendingDocument = document;
            try {
                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(type).putExtra(Intent.EXTRA_TITLE, filename), SAVE_DOCUMENT);
            } catch (ActivityNotFoundException exception) {
                pendingDocument = null;
                notifyUser(R.string.learner_picker_unavailable);
            }
        });
    }

    private void saveDocument(Uri path, PendingDocument document) {
        try (OutputStream stream = getContentResolver().openOutputStream(path, "wt")) {
            if (stream == null) throw new IOException();
            stream.write(document.bytes());
        } catch (IOException | SecurityException exception) {
            notifyUser(document.failedMessage());
            return;
        }
        notifyUser(document.savedMessage());
    }

    private void playbackFinished(String id, boolean failed) {
        if (id == null || !id.matches("[0-9]{1,12}")) return;
        runOnUiThread(() -> {
            if (learner != null) {
                learner.evaluateJavascript("window.dispatchEvent(new CustomEvent('nocapvocab-read-aloud',"
                        + "{detail:{id:" + id + ",failed:" + failed + "}}));", null);
            }
        });
    }

    private void notifyUser(int message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_LONG).show());
    }

    private void openInBrowser(Uri uri) {
        Intent browser = new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE);
        browser.setSelector(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_BROWSER));
        try {
            startActivity(browser);
        } catch (ActivityNotFoundException exception) {
            browser.setSelector(null);
            try {
                startActivity(browser);
            } catch (ActivityNotFoundException unavailable) {
                notifyUser(R.string.learner_browser_unavailable);
            }
        }
    }

    private final class PickerClient extends WebChromeClient {
        private void openPicker(FileChooserParams params) {
            String[] accepted = params.getAcceptTypes();
            boolean imagesOnly = accepted.length == 1 && "image/*".equals(accepted[0]);
            if (imagesOnly && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                try {
                    startActivityForResult(new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"), PICK_FILE);
                    return;
                } catch (ActivityNotFoundException unavailable) {
                    // Older or device-managed configurations can still have the system file picker.
                }
            }
            String filter = imagesOnly ? "image/*" : "*/*";
            Intent document = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(filter)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(document, PICK_FILE);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            finishFilePick(null);
            fileResult = callback;
            try {
                if (params.isCaptureEnabled()) {
                    File directory = new File(getCacheDir(), "camera");
                    if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
                    cameraFile = File.createTempFile("photo-", ".jpg", directory);
                    cameraUri = FileProvider.getUriForFile(LearnActivity.this, getPackageName() + ".camera", cameraFile);
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                            .putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    camera.setClipData(ClipData.newRawUri("photo", cameraUri));
                    startActivityForResult(camera, PICK_FILE);
                } else {
                    openPicker(params);
                }
            } catch (ActivityNotFoundException | IOException | SecurityException exception) {
                finishFilePick(null);
                notifyUser(params.isCaptureEnabled()
                        ? R.string.learner_camera_unavailable : R.string.learner_picker_unavailable);
            }
            return true;
        }
    }

    private final class AndroidActions {
        @JavascriptInterface
        public void openPermissionSettings() {
            runOnUiThread(() -> {
                Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null));
                try {
                    startActivity(details);
                } catch (ActivityNotFoundException | SecurityException exception) {
                    notifyUser(R.string.learner_permissions_unavailable);
                }
            });
        }

        @JavascriptInterface
        public void rewardHaptic(boolean milestone) {
            runOnUiThread(() -> {
                if (learner == null || !learner.hasWindowFocus()) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    VibratorManager manager = getSystemService(VibratorManager.class);
                    Vibrator vibrator = manager == null ? null : manager.getDefaultVibrator();
                    if (vibrator == null || !vibrator.hasVibrator()) return;
                    long[] rhythm = milestone ? MILESTONE_HAPTIC : ANSWER_HAPTIC;
                    vibrator.vibrate(VibrationEffect.createWaveform(rhythm, -1),
                            VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH));
                } else {
                    int effect = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                            ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.VIRTUAL_KEY;
                    learner.performHapticFeedback(effect);
                }
            });
        }

        @JavascriptInterface
        public void copyText(String text) {
            if (text == null || text.length() > 4000) return;
            runOnUiThread(() -> {
                ClipboardManager clipboard = getSystemService(ClipboardManager.class);
                if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("Vocapybara", text));
            });
        }

        @JavascriptInterface
        public void listen(int id, String language) {
            runOnUiThread(() -> dictation.listen(id, language));
        }

        @JavascriptInterface
        public void abortListening() {
            runOnUiThread(() -> dictation.cancel());
        }

        @JavascriptInterface
        public String readSession() {
            return getPreferences(MODE_PRIVATE).getString("siteSession", "");
        }

        @JavascriptInterface
        public void saveSession(String session) {
            if (session == null || session.length() > 512) return;
            if (session.isEmpty()) getPreferences(MODE_PRIVATE).edit().remove("siteSession").apply();
            else getPreferences(MODE_PRIVATE).edit().putString("siteSession", session).apply();
        }

        @JavascriptInterface
        public void shareLink(String title, String text, String link) {
            if (link == null || !link.startsWith(SITE + "/#")
                    || !link.substring(SITE.length() + 2).matches("(test|challenge)=[a-f0-9]{32}")) return;
            runOnUiThread(() -> {
                Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, text + "\n" + link);
                startActivity(Intent.createChooser(share, null));
            });
        }

        @JavascriptInterface
        public void saveBackup(String filename, String contents) {
            if (filename == null || !filename.matches("vocapybara-(?:abgleich-(?:geraet|konto)-)?[0-9-]+\\.json")
                    || contents == null || contents.length() > 2_000_000) {
                notifyUser(R.string.learner_backup_failed);
                return;
            }
            chooseDocumentDestination(filename, "application/json",
                    new PendingDocument(contents.getBytes(StandardCharsets.UTF_8),
                            R.string.learner_backup_saved, R.string.learner_backup_failed));
        }

        @JavascriptInterface
        public void saveVocabularyPdf(String filename, String encoded) {
            if (filename == null || !filename.matches("vocapybara-[a-z0-9-]{1,80}\\.pdf")
                    || encoded == null || encoded.length() > 18_000_000 || !encoded.startsWith("JVBERi0")) {
                notifyUser(R.string.learner_pdf_failed);
                return;
            }
            try {
                chooseDocumentDestination(filename, "application/pdf", new PendingDocument(
                        Base64.decode(encoded, Base64.NO_WRAP), R.string.learner_pdf_saved, R.string.learner_pdf_failed));
            } catch (IllegalArgumentException exception) {
                notifyUser(R.string.learner_pdf_failed);
            }
        }

        @JavascriptInterface
        public void installVoices() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));
                } catch (ActivityNotFoundException | SecurityException error) {
                    notifyUser(R.string.learner_voice_settings_unavailable);
                }
            });
        }

        @JavascriptInterface
        public boolean speak(String text, String language, int playbackId) {
            TextToSpeech engine = speech;
            if (!speechReady || engine == null || text == null || text.trim().isEmpty() || text.length() > 3000
                    || language == null || !language.matches("en-GB|fr-FR|de-DE") || playbackId < 0) return false;
            Set<Voice> voices = engine.getVoices();
            if (voices == null) return false;
            Locale locale = Locale.forLanguageTag(language);
            Comparator<Voice> preference = Comparator
                    .comparing((Voice candidate) -> locale.equals(candidate.getLocale())).reversed()
                    .thenComparing(Comparator.comparingInt(Voice::getQuality).reversed())
                    .thenComparingInt(Voice::getLatency)
                    .thenComparing(Voice::getName);
            Voice voice = voices.stream().filter(candidate -> !candidate.isNetworkConnectionRequired()
                    && (candidate.getFeatures() == null
                        || !candidate.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))
                    && locale.getLanguage().equals(candidate.getLocale().getLanguage()))
                    .min(preference).orElse(null);
            return voice != null && engine.setVoice(voice) == TextToSpeech.SUCCESS
                    && engine.setSpeechRate(0.96f) == TextToSpeech.SUCCESS
                    && engine.setPitch(1.0f) == TextToSpeech.SUCCESS
                    && engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, Integer.toString(playbackId))
                        == TextToSpeech.SUCCESS;
        }

        @JavascriptInterface
        public void stopSpeech() {
            if (speech != null) speech.stop();
        }
    }

    private final class AssetClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String host = url.getHost();
            if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())
                    && url.getPort() == -1 && url.getUserInfo() == null
                    && ("en.wiktionary.org".equals(host) || "en.wikipedia.org".equals(host) || "fr.wikipedia.org".equals(host))) {
                openInBrowser(url);
                return true;
            }
            return !isLocal(url) || !(String.valueOf(url.getPath()).equals("/index.html")
                    || String.valueOf(url.getPath()).equals("/"));
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if ("https".equals(uri.getScheme()) && SITE_HOST.equals(uri.getHost())
                    && uri.getPort() == -1 && uri.getUserInfo() == null && !request.isForMainFrame()
                    && path != null && path.startsWith("/api/")) return null;
            if (!isLocal(uri)) return response(403, "Forbidden", "");
            if (!"GET".equals(request.getMethod())) return response(405, "Method Not Allowed", "");
            return openAsset(uri);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            showUnavailable();
            return true;
        }
    }
}
