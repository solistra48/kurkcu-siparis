package com.kurkcu.ticaret;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        bildirimKanallari();
        registerPlugin(CepAramaPlugin.class);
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
        // Geri tuşu uygulamayı kapatmaz: sayfa açık pencereyi kapatır ya da önceki sayfaya döner (src/mobil/geri.ts).
        // Sayfa tanımlamıyorsa (giriş ekranı, bilgisayar görünümü) tarayıcı geçmişinde geri gidilir, geçmiş yoksa bir şey olmaz.
        WebView sayfa = getBridge().getWebView();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                sayfa.evaluateJavascript("(function(){if(!window.__geri)return 0;window.__geri();return 1})()", s -> {
                    if (!"1".equals(s) && sayfa.canGoBack()) sayfa.goBack();
                });
            }
        });
    }

    // Her bildirim türünün kendi sesi var. Android kanal sesini sonradan değiştirtmez:
    // ses değişecekse kanal kimliği de değişmeli (bildirim-gonder ve bildirim.ts ile aynı olmalı).
    private void bildirimKanallari() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager y = getSystemService(NotificationManager.class);
        // Kimlikler eski adlarıyla kaldı, kullanımları yer değiştirdi: yeni sipariş arp, tekrar arayan su damlası
        kanal(y, "siparis_su", "Müşteri tekrar aradı", R.raw.su_damlasi);
        kanal(y, "tekrar_arp", "Yeni sipariş ve arıza", R.raw.arp);
    }

    private void kanal(NotificationManager y, String kimlik, String ad, int ses) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel k = new NotificationChannel(kimlik, ad, NotificationManager.IMPORTANCE_HIGH);
        k.setSound(Uri.parse("android.resource://" + getPackageName() + "/raw/" + getResources().getResourceEntryName(ses)),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        k.enableVibration(true);
        k.setVibrationPattern(new long[] { 0, 200, 100, 200 });
        k.enableLights(true);
        k.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        y.createNotificationChannel(k);
    }
}
