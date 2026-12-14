package com.alaz.okey101;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Telefonun "yazı boyutu / ekran boyutu" ayarı oyun ölçülerini bozmasın
        android.webkit.WebView wv = getBridge().getWebView();
        wv.getSettings().setTextZoom(100);
        // Donanım hızlandırma pencere düzeyinde açık (manifest). WebView'i ayrıca bir donanım katmanına
        // çizdirmek her karede fazladan kopya demek; zayıf telefonlarda kasmaya yol açıyordu.
        wv.setLayerType(android.view.View.LAYER_TYPE_NONE, null);
    }
}
