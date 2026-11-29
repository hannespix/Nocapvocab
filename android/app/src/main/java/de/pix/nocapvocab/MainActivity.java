package de.pix.nocapvocab;

import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Keep inbound test/challenge links on our verified HTTPS origin. */
public class MainActivity extends LauncherActivity {
    private static final String ORIGIN = "https://nocapvocab.pixer.chatgpt.site/";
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
