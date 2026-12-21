package cn.wisdomcampus.app;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;

public class MainActivity extends AppCompatActivity {

    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + ASSET_HOST + "/index.html";
    private static final int PAPER_COLOR = Color.parseColor("#F7F6F2");
    private static final int DARK_BG_COLOR = Color.parseColor("#121210");

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private ValueCallback<Uri[]> filePathCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private long lastBackPressAt = 0L;
    private String pendingShortcutRoute = null;
    private boolean pageReady = false;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        setTheme(R.style.Theme_WisdomCampus);
        super.onCreate(savedInstanceState);

        extractShortcutRoute(getIntent());

        fileChooserLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (filePathCallback == null) return;
                    Uri[] results = null;
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        Intent data = result.getData();
                        if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                            int count = data.getClipData().getItemCount();
                            results = new Uri[count];
                            for (int i = 0; i < count; i++) {
                                results[i] = data.getClipData().getItemAt(i).getUri();
                            }
                        } else if (data.getData() != null) {
                            results = new Uri[]{data.getData()};
                        }
                    }
                    filePathCallback.onReceiveValue(results);
                    filePathCallback = null;
                }
        );

        boolean systemDark = (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        applySystemBars(systemDark);

        webView = new WebView(this);
        webView.setBackgroundColor(systemDark ? DARK_BG_COLOR : PAPER_COLOR);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        setContentView(webView);

        assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(ASSET_HOST)
                .addPathHandler("/", new WwwAssetsPathHandler(getAssets()))
                .build();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new WCNativeBridge(), "WCNative");

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (ASSET_HOST.equalsIgnoreCase(uri.getHost())) {
                    String path = uri.getPath();
                    if (path == null || path.isEmpty() || "/".equals(path)) {
                        uri = uri.buildUpon().path("/index.html").build();
                    } else if (path.endsWith("/")) {
                        uri = uri.buildUpon().path(path + "index.html").build();
                    }
                    return assetLoader.shouldInterceptRequest(uri);
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                if (ASSET_HOST.equalsIgnoreCase(uri.getHost())) {
                    return false;
                }
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    openInCustomTab(uri.toString());
                    return true;
                }
                if ("mailto".equals(scheme) || "tel".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException ignored) {}
                    return true;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pageReady = true;
                flushPendingShortcut();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                }
                filePathCallback = callback;
                try {
                    Intent chooser = params.createIntent();
                    fileChooserLauncher.launch(chooser);
                    return true;
                } catch (ActivityNotFoundException e) {
                    Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
                    fallback.addCategory(Intent.CATEGORY_OPENABLE);
                    fallback.setType("*/*");
                    try {
                        fileChooserLauncher.launch(Intent.createChooser(fallback, "选择文件"));
                        return true;
                    } catch (ActivityNotFoundException ex) {
                        filePathCallback = null;
                        Toast.makeText(MainActivity.this, "未找到可用的文件选择器", Toast.LENGTH_SHORT).show();
                        return false;
                    }
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean granted = true;
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                            if (ContextCompat.checkSelfPermission(MainActivity.this, android.Manifest.permission.CAMERA)
                                    != PackageManager.PERMISSION_GRANTED) {
                                granted = false;
                            }
                        } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                            if (ContextCompat.checkSelfPermission(MainActivity.this, android.Manifest.permission.RECORD_AUDIO)
                                    != PackageManager.PERMISSION_GRANTED) {
                                granted = false;
                            }
                        }
                    }
                    if (granted) request.grant(request.getResources());
                    else request.deny();
                });
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                String currentUrl = webView.getUrl() == null ? "" : webView.getUrl();
                if (currentUrl.contains("/eval/") || currentUrl.contains("/transparency/")) {
                    if (webView.canGoBack()) {
                        webView.goBack();
                        return;
                    }
                }
                webView.evaluateJavascript(
                        "window.__wcHandleNativeBack ? window.__wcHandleNativeBack() : '{\"handled\":false}'",
                        raw -> {
                            boolean handled = false;
                            try {
                                String cleaned = raw == null ? "" : raw;
                                if (cleaned.startsWith("\"") && cleaned.endsWith("\"")) {
                                    cleaned = new JSONObject("{\"v\":" + cleaned + "}").getString("v");
                                }
                                JSONObject obj = new JSONObject(cleaned);
                                handled = obj.optBoolean("handled", false);
                            } catch (Exception ignored) {}

                            if (!handled) {
                                long now = System.currentTimeMillis();
                                if (now - lastBackPressAt < 2000L) {
                                    finish();
                                } else {
                                    lastBackPressAt = now;
                                    Toast.makeText(MainActivity.this, "再按一次退出 WisdomCampus", Toast.LENGTH_SHORT).show();
                                }
                            }
                        }
                );
            }
        });

        webView.loadUrl(START_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        extractShortcutRoute(intent);
        flushPendingShortcut();
    }

    private void extractShortcutRoute(@Nullable Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra("wc_route");
        if (route != null && !route.trim().isEmpty()) {
            pendingShortcutRoute = route.trim().replaceAll("[^a-zA-Z0-9_-]", "");
        }
    }

    private void flushPendingShortcut() {
        if (!pageReady || pendingShortcutRoute == null || webView == null) return;
        final String route = pendingShortcutRoute;
        pendingShortcutRoute = null;
        webView.postDelayed(() -> webView.evaluateJavascript(
                "window.__wcOpenNativeShortcut && window.__wcOpenNativeShortcut('" + route + "')",
                null
        ), 220);
    }

    private void applySystemBars(boolean isDark) {
        Window window = getWindow();
        int bg = isDark ? DARK_BG_COLOR : PAPER_COLOR;
        window.setStatusBarColor(bg);
        window.setNavigationBarColor(bg);
        WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!isDark);
        controller.setAppearanceLightNavigationBars(!isDark);
    }

    private void openInCustomTab(String url) {
        try {
            CustomTabColorSchemeParams colorParams = new CustomTabColorSchemeParams.Builder()
                    .setToolbarColor(PAPER_COLOR)
                    .build();
            CustomTabsIntent customTabsIntent = new CustomTabsIntent.Builder()
                    .setDefaultColorSchemeParams(colorParams)
                    .setShowTitle(true)
                    .build();
            customTabsIntent.launchUrl(this, Uri.parse(url));
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (ActivityNotFoundException ignored) {
                Toast.makeText(this, "无法打开外部链接", Toast.LENGTH_SHORT).show();
            }
        }
    }

    private void saveAndShareFile(String filename, String base64, String mimeType, boolean share) {
        String safeName = (filename == null || filename.trim().isEmpty() ? "export.txt" : filename.trim())
                .replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
        String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                ? "application/octet-stream"
                : mimeType.split(";")[0].trim();

        byte[] data;
        try {
            data = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            runOnUiThread(() -> Toast.makeText(this, "文件内容编码无效", Toast.LENGTH_SHORT).show());
            return;
        }

        // 1) Android 10+ 同步留存一份副本到系统 Downloads/WisdomCampus/
        boolean savedToDownloads = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/WisdomCampus");
                Uri dlUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (dlUri != null) {
                    try (OutputStream out = resolver.openOutputStream(dlUri)) {
                        if (out != null) {
                            out.write(data);
                            out.flush();
                            savedToDownloads = true;
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        // 2) 写入应用缓存并通过 FileProvider 拉起系统分享或导入日历面板
        File exportDir = new File(getCacheDir(), "exports");
        if (!exportDir.exists()) exportDir.mkdirs();
        File outFile = new File(exportDir, safeName);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(data);
            fos.flush();
        } catch (IOException e) {
            runOnUiThread(() -> Toast.makeText(this, "保存文件失败", Toast.LENGTH_SHORT).show());
            return;
        }

        final boolean dlOk = savedToDownloads;
        runOnUiThread(() -> {
            if (dlOk) {
                Toast.makeText(this, "已保存到「下载/WisdomCampus」：" + safeName, Toast.LENGTH_SHORT).show();
            }
            if (!share) return;
            try {
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", outFile);
                if (safeName.toLowerCase(Locale.ROOT).endsWith(".ics")) {
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                    viewIntent.setDataAndType(uri, "text/calendar");
                    viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    if (viewIntent.resolveActivity(getPackageManager()) != null) {
                        startActivity(Intent.createChooser(viewIntent, "导入到手机日历或选择应用"));
                        return;
                    }
                }
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType(safeMime);
                sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
                sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(sendIntent, "分享或保存：" + safeName));
            } catch (Exception e) {
                if (!dlOk) Toast.makeText(this, "无法拉起系统分享面板", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void printHtmlDocument(String title, String html) {
        runOnUiThread(() -> {
            try {
                final WebView printView = new WebView(this);
                printView.getSettings().setJavaScriptEnabled(false);
                printView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                        if (pm == null) return;
                        String jobName = (title == null || title.trim().isEmpty()) ? "WisdomCampus-研报" : title.trim();
                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                        pm.print(jobName, adapter, new PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .build());
                    }
                });
                printView.loadDataWithBaseURL(START_URL, html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                Toast.makeText(this, "调起系统打印失败", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void triggerHaptic(String style) {
        try {
            long ms = "success".equals(style) ? 20L : ("warning".equals(style) ? 35L : 12L);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) {
                    vm.getDefaultVibrator().vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                }
            } else {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                    } else {
                        v.vibrate(ms);
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class WCNativeBridge {
        @JavascriptInterface
        public String getPlatform() {
            return "android";
        }

        @JavascriptInterface
        public String getVersion() {
            return "16.0.0";
        }

        @JavascriptInterface
        public void setTheme(boolean isDark) {
            runOnUiThread(() -> {
                applySystemBars(isDark);
                if (webView != null) webView.setBackgroundColor(isDark ? DARK_BG_COLOR : PAPER_COLOR);
            });
        }

        @JavascriptInterface
        public void haptic(String style) {
            triggerHaptic(style);
        }

        @JavascriptInterface
        public void saveBase64File(String filename, String base64, String mimeType, boolean share) {
            saveAndShareFile(filename, base64, mimeType, share);
        }

        @JavascriptInterface
        public void printHtml(String title, String html) {
            printHtmlDocument(title, html);
        }

        @JavascriptInterface
        public void openExternal(String url) {
            if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) return;
            runOnUiThread(() -> openInCustomTab(url));
        }
    }

    private static final class WwwAssetsPathHandler implements WebViewAssetLoader.PathHandler {
        private final AssetManager assets;

        WwwAssetsPathHandler(AssetManager assets) {
            this.assets = assets;
        }

        @Nullable
        @Override
        public WebResourceResponse handle(@NonNull String path) {
            String clean = path.startsWith("/") ? path.substring(1) : path;
            if (clean.contains("..")) return null;
            if (clean.isEmpty() || clean.endsWith("/")) clean = clean + "index.html";
            try {
                InputStream is = assets.open("www/" + clean);
                return new WebResourceResponse(guessMime(clean), "UTF-8", is);
            } catch (IOException e) {
                try {
                    InputStream idx = assets.open("www/" + clean + "/index.html");
                    return new WebResourceResponse("text/html", "UTF-8", idx);
                } catch (IOException ignored) {
                    return null;
                }
            }
        }

        private static String guessMime(String name) {
            String lower = name.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
            if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
            if (lower.endsWith(".css")) return "text/css";
            if (lower.endsWith(".json")) return "application/json";
            if (lower.endsWith(".png")) return "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
            if (lower.endsWith(".webp")) return "image/webp";
            if (lower.endsWith(".svg")) return "image/svg+xml";
            if (lower.endsWith(".ico")) return "image/x-icon";
            if (lower.endsWith(".woff2")) return "font/woff2";
            if (lower.endsWith(".woff")) return "font/woff";
            if (lower.endsWith(".ttf")) return "font/ttf";
            if (lower.endsWith(".xml")) return "application/xml";
            if (lower.endsWith(".txt")) return "text/plain";
            return "application/octet-stream";
        }
    }
}
