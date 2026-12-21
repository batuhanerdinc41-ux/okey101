package com.alaz.okey101;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    // Açılış logosu oyun sayfası çizilene kadar kalır (en fazla 3 saniye): arada boş/beyaz ekran görünmez
    private volatile boolean pageReady = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        final long started = SystemClock.uptimeMillis();
        splash.setKeepOnScreenCondition(() -> !pageReady && SystemClock.uptimeMillis() - started < 3000);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        hideSystemBars();
        if (getBridge() == null || getBridge().getWebView() == null) { pageReady = true; return; }
        WebView wv = getBridge().getWebView();
        wv.setBackgroundColor(0xFF0B1D3A);
        // Telefonun "yazı boyutu / ekran boyutu" ayarı oyun ölçülerini bozmasın
        wv.getSettings().setTextZoom(100);
        // Sayfanın viewport ayarı (küçük ekranda 360 yüksekliğe sığdırma, app.js) Chrome'daki gibi uygulansın
        wv.getSettings().setUseWideViewPort(true);
        wv.getSettings().setLoadWithOverviewMode(false);
        // Donanım hızlandırma pencere düzeyinde açık (manifest). WebView'i ayrıca bir donanım katmanına
        // çizdirmek her karede fazladan kopya demek; zayıf telefonlarda kasmaya yol açıyordu.
        wv.setLayerType(android.view.View.LAYER_TYPE_NONE, null);
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) {
                // sayfa yüklendi; ilk karenin çizilmesi için kısa bir pay
                webView.postDelayed(() -> pageReady = true, 150);
            }
        });
    }

    // Oyun tam ekran: üstteki saat şeridi ve sağdaki gezinme tuşları gizlenir, kenardan kaydırınca kısa süre görünür
    private void hideSystemBars() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (c == null) return;
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }
}
