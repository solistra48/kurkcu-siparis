package com.kurkcu.ticaret;

import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

// Firebase mesajları: "ara" komutunu burası alır, ötekiler (yeni sipariş gibi) eskisi gibi eklentiye gider
public class Mesajlar extends MessagingService {
    @Override
    public void onMessageReceived(@NonNull RemoteMessage m) {
        if (!"ara".equals(m.getData().get("tur"))) { super.onMessageReceived(m); return; }
        long komut;
        try { komut = Long.parseLong(String.valueOf(m.getData().get("komut"))); } catch (NumberFormatException e) { return; }
        CepArayici.ara(getApplicationContext(), m.getData().get("no"), komut, m.getSentTime());
    }

    @Override
    public void onNewToken(@NonNull String t) {
        super.onNewToken(t);
        CepHat.bildir(getApplicationContext(), t, CepArayici.izinVar(getApplicationContext()));
    }
}
