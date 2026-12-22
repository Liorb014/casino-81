package com.lior.casino81;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/** The game in full screen. It opens only the game's own site; any other link goes to the browser. */
public class MainActivity extends Activity {
    private WebView web;
    private PermissionRequest asked;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(12, 7, 9));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " Casino81App/1");
        CookieManager.getInstance().setAcceptCookie(true);
        final String host = Uri.parse(BuildUrl.URL).getHost();
        web.setWebViewClient(new WebViewClient() {
            // Replaces the method of Android 7 and up; the library this is compiled against is older and doesn't have it.
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("https".equals(u.getScheme()) && host.equals(u.getHost())) return false;
                if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* no browser */ }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                String page = "<html dir=rtl><meta name=viewport content='width=device-width'><body style='background:#0c0709;color:#e2bd68;font:20px sans-serif;display:grid;place-items:center;height:95vh;text-align:center'>"
                    + "<div>אין חיבור לקזינו.<br><br><a href='" + BuildUrl.URL + "' style='display:inline-block;padding:14px 28px;border-radius:14px;background:#d9a94c;color:#241306;text-decoration:none;font-weight:bold'>לנסות שוב</a></div>";
                v.loadDataWithBaseURL(BuildUrl.URL, page, "text/html", "utf-8", null);
            }
            @Override public void onPageFinished(WebView v, String url) { CookieManager.getInstance().flush(); }
        });
        // The microphone, for the voice calls, and only for the game's own site.
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                boolean mic = false;
                for (String k : r.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(k)) mic = true;
                if (!mic || !host.equals(r.getOrigin().getHost())) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { r.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE }); return; }
                asked = r;
                requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, 1);
            }
        });
        // In full screen Android doesn't make room for the keyboard by itself.
        final FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(Color.rgb(12, 7, 9));
        box.addView(web);
        box.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                int k = in.getSystemWindowInsetBottom();
                v.setPadding(0, 0, 0, k > getResources().getDisplayMetrics().density * 120 ? k : 0);
                return in;
            }
        });
        setContentView(box);
        web.loadUrl(BuildUrl.URL);
    }
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] got) {
        if (asked == null) return;
        if (got.length > 0 && got[0] == PackageManager.PERMISSION_GRANTED) asked.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE }); else asked.deny();
        asked = null;
    }
    @Override public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (on) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
    @Override protected void onPause() { super.onPause(); web.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override public void onBackPressed() { moveTaskToBack(true); }
}
