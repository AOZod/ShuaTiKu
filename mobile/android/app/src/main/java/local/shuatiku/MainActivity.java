package local.shuatiku;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;

/**
 * 极简 WebView 壳：界面与题库解析全部在前端（assets/www），
 * 这里只提供三样原生能力：文件选择、本地持久化、剪贴板。
 */
public class MainActivity extends Activity {

    private static final int REQ_PICK = 1001;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private SharedPreferences sp;
    private volatile String currentView = "home";
    private long lastBackAt = 0L;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        sp = getSharedPreferences("shuatiku", Context.MODE_PRIVATE);

        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);

        web.setBackgroundColor(0xFFF4F6F9);
        web.addJavascriptInterface(new Bridge(), "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true;    // 应用内没有外链，阻止任何跳转
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            /**
             * 只要设置了 WebChromeClient，alert/confirm 默认实现就直接 return false，
             * 对话框被静默丢弃（导入报错、删除确认都变成"没反应"）。这里接管。
             */
            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("提示")
                        .setMessage(message)
                        .setCancelable(false)
                        .setPositiveButton("知道了", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.confirm();
                            }
                        })
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("请确认")
                        .setMessage(message)
                        .setCancelable(false)
                        .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.confirm();
                            }
                        })
                        .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.cancel();
                            }
                        })
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    // 用 SAF 打开系统文档选择器：能访问下载、微信、QQ 保存的文件
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(i, REQ_PICK);
                } catch (Exception e) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });

        web.loadUrl("file:///android_asset/www/index.html");
        warnOldWebView();
    }

    /** 前端用了 ES2017 语法，内核过旧会白屏，提前给出提示 */
    private void warnOldWebView() {
        try {
            String ua = web.getSettings().getUserAgentString();
            int i = ua.indexOf("Chrome/");
            if (i < 0) return;
            String rest = ua.substring(i + 7);
            int j = 0;
            while (j < rest.length() && Character.isDigit(rest.charAt(j))) j++;
            if (j == 0) return;
            int major = Integer.parseInt(rest.substring(0, j));
            if (major >= 70) return;
            new AlertDialog.Builder(this)
                    .setTitle("建议先更新系统组件")
                    .setMessage("当前网页内核版本较旧（Chrome/" + major + "），界面可能显示异常。\n\n"
                            + "请在应用商店更新「Android System WebView」或「Chrome」后重试。")
                    .setPositiveButton("知道了", null)
                    .show();
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req != REQ_PICK) {
            super.onActivityResult(req, res, data);
            return;
        }
        if (fileCallback == null) return;
        Uri[] uris = null;
        if (res == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                List<Uri> list = new ArrayList<>();
                for (int i = 0; i < clip.getItemCount(); i++) list.add(clip.getItemAt(i).getUri());
                uris = list.toArray(new Uri[0]);
            } else if (data.getData() != null) {
                uris = new Uri[]{data.getData()};
            }
        }
        fileCallback.onReceiveValue(uris);
        fileCallback = null;
    }

    @Override
    public void onBackPressed() {
        if ("home".equals(currentView)) {
            long now = System.currentTimeMillis();
            if (now - lastBackAt < 2000) {
                super.onBackPressed();
            } else {
                lastBackAt = now;
                Toast.makeText(this, "再按一次退出", Toast.LENGTH_SHORT).show();
            }
            return;
        }
        // 交给页面处理：答题页确认退出、设置页回首页
        web.evaluateJavascript("window.__androidBack && window.__androidBack();", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("Android");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** 暴露给页面的原生能力 */
    private class Bridge {
        @JavascriptInterface
        public String getKv(String key) {
            return sp.getString(key, null);
        }

        @JavascriptInterface
        public void setKv(String key, String value) {
            sp.edit().putString(key, value).apply();
        }

        @JavascriptInterface
        public void delKv(String key) {
            sp.edit().remove(key).apply();
        }

        @JavascriptInterface
        public void copy(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("刷题库", text));
                }
            });
        }

        @JavascriptInterface
        public void setView(String view) {
            currentView = view == null ? "home" : view;
        }

        @JavascriptInterface
        public void toast(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, text, Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public String appVersion() {
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return "v" + pi.versionName;
            } catch (Exception e) {
                return "v1.0.0";
            }
        }
    }
}
