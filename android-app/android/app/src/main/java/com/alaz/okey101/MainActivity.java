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
        wv.setLayerType(android.view.View.LAYER_TYPE_HARDWARE, null);
    }
}
