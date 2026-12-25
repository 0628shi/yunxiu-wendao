package com.yunxiu.wendao;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/**
 * 云岫问道的 Android 外壳：一个严格离线的本地 WebView。
 * 游戏逻辑、界面与字体都在 assets/www 内；这里只负责显示、存档、震动与返回键。
 */
public class MainActivity extends Activity {
    private static final String START_URL = "file:///android_asset/www/index.html";
    private static final String SAVE_NAME = "yunxiu_save";
    private static final String SAVE_KEY = "save";
    private WebView webView;
    private SharedPreferences prefs;
    private long lastBackAt = 0L;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(SAVE_NAME, MODE_PRIVATE);
        configureSystemBars();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(241, 234, 220));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debuggable);

        webView.addJavascriptInterface(new AndroidBridge(getApplicationContext(), prefs), "YunxiuAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // 游戏没有外链；只允许本地资源留在 WebView 中。
                String url = request.getUrl() == null ? "" : request.getUrl().toString();
                return !url.startsWith("file:///android_asset/www/");
            }
        });
        setContentView(webView);
        if (savedInstanceState == null) {
            webView.loadUrl(START_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    @SuppressWarnings("deprecation")
    private void configureSystemBars() {
        Window window = getWindow();
        window.setStatusBarColor(Color.rgb(241, 234, 220));
        window.setNavigationBarColor(Color.rgb(247, 242, 232));
        View decor = window.getDecorView();
        int flags = decor.getSystemUiVisibility();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(flags);
    }

    private void callJavaScript(String script) {
        if (webView != null) webView.evaluateJavascript(script, null);
    }

    private void saveGame() {
        callJavaScript("(function(){try{if(window.YunxiuApp&&window.YunxiuApp.saveNow)window.YunxiuApp.saveNow();}catch(e){}})()");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
            callJavaScript("(function(){try{if(window.YunxiuApp&&window.YunxiuApp.refresh)window.YunxiuApp.refresh();}catch(e){}})()");
        }
    }

    @Override
    protected void onPause() {
        // 先把进度交给 SharedPreferences，再停掉 WebView 计时器以节省电量。
        saveGame();
        super.onPause();
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("YunxiuAndroid");
            webView.loadUrl("about:blank");
            webView.clearHistory();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
            "(function(){try{return window.handleAndroidBack?String(window.handleAndroidBack()):'false';}catch(e){return 'false';}})()",
            value -> {
                if ("\"true\"".equals(value) || "true".equals(value)) return;
                long now = SystemClock.elapsedRealtime();
                if (now - lastBackAt <= 2000L) {
                    finish();
                } else {
                    lastBackAt = now;
                    Toast.makeText(MainActivity.this, "再按一次，暂别山门", Toast.LENGTH_SHORT).show();
                }
            }
        );
    }

    /** 仅暴露最小接口给本地游戏页。 */
    public static class AndroidBridge {
        private final Context context;
        private final SharedPreferences prefs;

        AndroidBridge(Context context, SharedPreferences prefs) {
            this.context = context;
            this.prefs = prefs;
        }

        @JavascriptInterface
        public String loadGame() {
            String value = prefs.getString(SAVE_KEY, "");
            return value == null ? "" : value;
        }

        @JavascriptInterface
        public void saveGame(String json) {
            if (json == null || json.length() < 2 || json.length() > 2000000) return;
            prefs.edit().putString(SAVE_KEY, json).apply();
        }

        @JavascriptInterface
        public void clearGame() {
            prefs.edit().remove(SAVE_KEY).apply();
        }

        @JavascriptInterface
        public void vibrate(int milliseconds) {
            if (milliseconds < 1 || milliseconds > 80) return;
            try {
                Vibrator vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
                if (vibrator == null || !vibrator.hasVibrator()) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(milliseconds, 64));
                } else {
                    vibrator.vibrate(milliseconds);
                }
            } catch (SecurityException ignored) {
                // 设备禁止震动时直接跳过。
            }
        }

        @JavascriptInterface
        public String getVersion() {
            return "1.3.0";
        }
    }
}
