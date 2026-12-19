package com.kurkcu.ticaret;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.telecom.TelecomManager;
import androidx.core.app.NotificationCompat;

// Bilgisayardaki programda telefon işaretine basılınca gelen komut: bu telefondan arar.
// Yalnız bağlantısı açılmış telefonda çalışır; geciken ya da ikinci kez gelen komut aranmaz.
final class CepArayici {
    private static final String KANAL = "cepten_ara";
    private static long sonKomut = 0;

    private CepArayici() {}

    static boolean izinVar(Context c) { return c.checkCallingOrSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED; }

    private static boolean gorusmede(Context c) {
        try { return ((TelecomManager) c.getSystemService(Context.TELECOM_SERVICE)).isInCall(); } catch (SecurityException e) { return false; }
    }

    @SuppressLint("MissingPermission")
    static void ara(Context c, String no, long komut, long gonderildi) {
        if (CepHat.ayar(c) == null || no == null || !no.matches("\\d{7,11}")) return;
        synchronized (CepArayici.class) { if (komut <= sonKomut) return; sonKomut = komut; }
        if (gonderildi > 0 && System.currentTimeMillis() - gonderildi > 60000) { CepHat.komutSonuc(c, komut, "gec"); return; }
        if (!izinVar(c)) { CepHat.komutSonuc(c, komut, "izin-yok"); return; }
        if (gorusmede(c)) { CepHat.komutSonuc(c, komut, "mesgul"); return; }
        try {
            ((TelecomManager) c.getSystemService(Context.TELECOM_SERVICE)).placeCall(Uri.fromParts("tel", no, null), new Bundle());
            for (int i = 0; i < 12; i++) {
                Thread.sleep(300);
                if (gorusmede(c)) { CepHat.komutSonuc(c, komut, "ariyor"); return; }
            }
        } catch (InterruptedException e) { return; } catch (Exception e) { /* aşağıda bildirim gösterilir */ }
        // Android aramayı kendiliğinden başlatmadıysa bildirime dokununca arar
        bildirim(c, no);
        CepHat.komutSonuc(c, komut, "dokun");
    }

    private static void bildirim(Context c, String no) {
        NotificationManager y = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) y.createNotificationChannel(new NotificationChannel(KANAL, "Bilgisayardan arama", NotificationManager.IMPORTANCE_HIGH));
        PendingIntent p = PendingIntent.getActivity(c, 1, new Intent(Intent.ACTION_CALL, Uri.fromParts("tel", no, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        y.notify(8780, new NotificationCompat.Builder(c, KANAL).setSmallIcon(android.R.drawable.sym_action_call).setContentTitle("Ara: " + no).setContentText("Aramak için dokunun")
            .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_CALL).setAutoCancel(true).setTimeoutAfter(120000).setContentIntent(p).build());
    }
}
