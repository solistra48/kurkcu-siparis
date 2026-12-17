package com.kurkcu.ticaret;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android 15 sayfayı durum çubuğunun altına kadar uzatıyor; geri tuşu saat/bildirim
        // simgelerinin altında kalıp dokunuşu kaçırıyordu. Sayfayı çubukların arasına sığdır.
        View webView = getBridge().getWebView();
        View kutu = (View) webView.getParent();
        kutu.setBackgroundColor(Color.parseColor("#0F1B2D"));
        WindowCompat.getInsetsController(getWindow(), kutu).setAppearanceLightStatusBars(false);
        WindowCompat.getInsetsController(getWindow(), kutu).setAppearanceLightNavigationBars(false);
        ViewCompat.setOnApplyWindowInsetsListener(kutu, (v, insets) -> {
            Insets c = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets k = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(c.left, c.top, c.right, Math.max(c.bottom, k.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
    }
}
