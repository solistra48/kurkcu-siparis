package com.kurkcu.ticaret;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.telephony.TelephonyManager;

// Telefon çalınca Android haber verir; uygulama kapalı olsa da çalışır.
// Yalnız "Gelen arama" özelliği açılmış telefonda gönderir, ötekilerde hiçbir şey yapmaz.
public class GelenArama extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context c, Intent i) {
        if (!TelephonyManager.ACTION_PHONE_STATE_CHANGED.equals(i.getAction())) return;
        if (!TelephonyManager.EXTRA_STATE_RINGING.equals(i.getStringExtra(TelephonyManager.EXTRA_STATE))) return;
        // Android aynı çalışı iki kez bildirir, birinde numara yoktur. Gizli numarada hiç gelmez.
        final String no = i.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER);
        if (no == null || no.replaceAll("\\D", "").length() < 7) return;
        final Context u = c.getApplicationContext();
        if (CepHat.ayar(u) == null) return;
        final PendingResult p = goAsync();
        new Thread(() -> { try { CepHat.gonder(u, no); } finally { p.finish(); } }).start();
    }
}
