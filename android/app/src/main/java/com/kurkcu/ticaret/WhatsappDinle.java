package com.kurkcu.ticaret;

import android.Manifest;
import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

// WhatsApp bildirimi gelince yazanın adı, numarası, saati ve bildirimdeki mesajları programdaki WhatsApp listesine gönderilir.
// Yalnız "Telefon bağlantısı" açılmış ve bildirim izni verilmiş telefonda çalışır.
public class WhatsappDinle extends NotificationListenerService {
    private static final Pattern JID = Pattern.compile("(\\d{7,15})@s\\.whatsapp\\.net");
    private static final ExecutorService SIRA = Executors.newSingleThreadExecutor();
    // Aynı mesajın bildirimi birkaç kez yenilenebilir; kişi başına gönderilen son mesajın saati
    private static final Map<String, Long> GONDERILEN = new LinkedHashMap<String, Long>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Long> e) { return size() > 300; }
    };

    static boolean izinVar(Context c) {
        String s = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (s == null) return false;
        for (String p : s.split(":")) {
            ComponentName n = ComponentName.unflattenFromString(p);
            if (n != null && n.getPackageName().equals(c.getPackageName())) return true;
        }
        return false;
    }

    // Servis yeniden bağlanınca ekranda duran bildirimler de alınır, arada kaçan olmasın
    @Override
    public void onListenerConnected() {
        try {
            StatusBarNotification[] l = getActiveNotifications();
            if (l != null) for (StatusBarNotification s : l) onNotificationPosted(s);
        } catch (Exception e) { /* yeni mesajlar yine gelir */ }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification s) {
        if (s == null || !("com.whatsapp".equals(s.getPackageName()) || "com.whatsapp.w4b".equals(s.getPackageName()))) return;
        final Context c = getApplicationContext();
        if (CepHat.ayar(c) == null) return;
        try { isle(c, s); } catch (Exception e) { /* tanınmayan bildirim */ }
    }

    private static void isle(Context c, StatusBarNotification s) {
        Notification n = s.getNotification();
        Bundle x = n.extras;
        if (x == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return; // "3 sohbetten 5 mesaj" özeti
        Parcelable[] mesajlar = x.getParcelableArray(Notification.EXTRA_MESSAGES);
        boolean mesajVar = mesajlar != null && mesajlar.length > 0;
        if (!Notification.CATEGORY_MESSAGE.equals(n.category) && !mesajVar) return; // arama, yedekleme vb.
        String kimlik = String.valueOf(s.getTag());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) kimlik += " " + n.getShortcutId();
        if (kimlik.contains("@g.us") || kimlik.contains("@broadcast") || kimlik.contains("@newsletter")) return;
        if (x.getBoolean("android.isGroupConversation")) return; // gruplar listeye girmez

        CharSequence b = x.getCharSequence(Notification.EXTRA_TITLE);
        final String ad = b == null ? "" : b.toString()
            .replaceAll("[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF]", "").replace('\u00A0', ' ')
            .replaceAll("\\s*\\(\\d+ [^)]*(mesaj|message)[^)]*\\)\\s*:?$", "").trim();
        if (ad.isEmpty()) return;
        // Bildirimde okunmamış mesajların hepsi durur. Göndereni boş olanlar bizim bildirimden yazdığımız cevaplardır, alınmaz.
        long t = 0;
        boolean kendi = false;
        final JSONArray yazilar = new JSONArray();
        if (mesajVar) for (Parcelable p : mesajlar) {
            if (!(p instanceof Bundle)) continue;
            Bundle y = (Bundle) p;
            if (y.getCharSequence("sender") == null && y.get("sender_person") == null) { kendi = true; continue; }
            long z = y.getLong("time", 0);
            t = Math.max(t, z);
            ekle(yazilar, z, y.getCharSequence("text"));
        }
        if (t == 0 && kendi) return; // yalnız kendi cevabımız
        if (yazilar.length() == 0) ekle(yazilar, n.when > 0 ? n.when : s.getPostTime(), x.getCharSequence(Notification.EXTRA_TEXT));
        final long zaman = t > 0 ? t : n.when > 0 ? n.when : s.getPostTime();
        synchronized (GONDERILEN) {
            Long son = GONDERILEN.get(ad);
            if (son != null && son >= zaman) return;
            GONDERILEN.put(ad, zaman);
        }
        final Matcher m = JID.matcher(kimlik);
        final String jidNo = m.find() ? m.group(1) : null;
        SIRA.execute(() -> {
            String no = jidNo != null ? jidNo : ad.matches("\\+?[\\d\\s().\\-]{7,24}") ? ad.replaceAll("\\D", "") : rehberden(c, ad);
            CepHat.whatsapp(c, no, ad, zaman, yazilar);
        });
    }

    private static void ekle(JSONArray l, long zaman, CharSequence metin) {
        if (metin == null || metin.toString().trim().isEmpty()) return;
        String m = metin.toString().trim();
        try { l.put(new JSONObject().put("z", zaman).put("m", m.length() > 500 ? m.substring(0, 500) : m)); } catch (Exception e) { /* mesajsız da listeye düşer */ }
    }

    static boolean rehberIzni(Context c) { return c.checkCallingOrSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED; }

    // Rehberde bu adla kayıtlı kişinin numarası. Aynı adda birden çok farklı numara varsa yanlış müşteri açılmasın diye boş döner.
    private static String rehberden(Context c, String ad) {
        if (!rehberIzni(c)) return null;
        Set<String> wp = new HashSet<>(), tel = new HashSet<>();
        try (Cursor k = c.getContentResolver().query(ContactsContract.Data.CONTENT_URI,
            new String[] { ContactsContract.Data.MIMETYPE, ContactsContract.Data.DATA1 },
            ContactsContract.Data.DISPLAY_NAME + " = ? AND " + ContactsContract.Data.MIMETYPE + " IN (?, ?, ?)",
            new String[] { ad, ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE, "vnd.android.cursor.item/vnd.com.whatsapp.profile", "vnd.android.cursor.item/vnd.com.whatsapp.w4b.profile" }, null)) {
            while (k != null && k.moveToNext()) {
                String tur = k.getString(0), d = k.getString(1);
                if (d == null) continue;
                if (tur.contains("whatsapp")) {
                    Matcher m = JID.matcher(d);
                    if (m.find()) wp.add(sade(m.group(1)));
                } else if (d.replaceAll("\\D", "").length() >= 7) tel.add(sade(d));
            }
        } catch (Exception e) { return null; }
        if (wp.size() == 1) return wp.iterator().next();
        return wp.isEmpty() && tel.size() == 1 ? tel.iterator().next() : null;
    }

    // "+90 532…", "0532…" ve "532…" aynı numaradır
    private static String sade(String v) {
        String d = v.replaceAll("\\D", "").replaceFirst("^00", "");
        return d.matches("(90|0)?[2-58]\\d{9}") ? "0" + d.substring(d.length() - 10) : d;
    }
}
