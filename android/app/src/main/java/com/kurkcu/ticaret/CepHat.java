package com.kurkcu.ticaret;

import android.content.Context;
import android.os.Build;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

// Gelen aramayı programa gönderen telefonun ayarı. Yedeğe girmeyen klasörde durur, başka telefona taşınmaz.
final class CepHat {
    private CepHat() {}

    private static File dosya(Context c, String ad) { return new File(c.getNoBackupFilesDir(), ad); }

    private static synchronized String oku(Context c, String ad) {
        File f = dosya(c, ad);
        if (!f.exists()) return "";
        try (FileInputStream g = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int n = 0;
            while (n < b.length) { int k = g.read(b, n, b.length - n); if (k < 0) break; n += k; }
            return new String(b, 0, n, StandardCharsets.UTF_8);
        } catch (Exception e) { return ""; }
    }

    private static synchronized void yaz(Context c, String ad, String metin) throws Exception {
        try (FileOutputStream g = new FileOutputStream(dosya(c, ad))) { g.write(metin.getBytes(StandardCharsets.UTF_8)); }
    }

    static JSONObject ayar(Context c) {
        try { return new JSONObject(oku(c, "cephat.json")); } catch (Exception e) { return null; }
    }

    static void kaydet(Context c, String adres, String acik, String anahtar) throws Exception {
        yaz(c, "cephat.json", new JSONObject().put("adres", adres).put("acik", acik).put("anahtar", anahtar).toString());
        dosya(c, "cephat-son.txt").delete();
    }

    static void sil(Context c) {
        dosya(c, "cephat.json").delete();
        dosya(c, "whatsapp-son.txt").delete();
        dosya(c, "cephat-son.txt").delete();
    }

    static String son(Context c) { return oku(c, "cephat-son.txt"); }

    // Son denemenin saati ve sonucu; numara yazılmaz
    private static void sonYaz(Context c, String sonuc) {
        try { yaz(c, "cephat-son.txt", System.currentTimeMillis() + "|" + sonuc); } catch (Exception e) { /* yalnız bilgi */ }
    }

    // Android yayın alıcısına yaklaşık 10 saniye verir; o süre içinde birkaç kez denenir
    static void gonder(Context c, String numara) {
        JSONObject a = ayar(c);
        if (a == null) return;
        long bitis = System.currentTimeMillis() + 8500;
        String sonuc = "internet-yok";
        while (System.currentTimeMillis() < bitis) {
            try {
                sonuc = dene(a, numara, (int) Math.max(1000, Math.min(4000, bitis - System.currentTimeMillis())));
                break;
            } catch (Exception e) {
                sonuc = "internet-yok";
                try { Thread.sleep(600); } catch (InterruptedException x) { break; }
            }
        }
        sonYaz(c, sonuc);
    }

    private static String dene(JSONObject a, String numara, int sure) throws Exception {
        return cagir(a, "cep_arama_yaz", new JSONObject().put("p_numara", numara), sure);
    }

    // Telefonun bildirim adresi ve arama izni programa bildirilir; bilgisayardan "ara" komutu bu adrese gelir
    static void bildir(Context c, String fcm, boolean arar) {
        JSONObject a = ayar(c);
        if (a == null || fcm == null) return;
        try { cagir(a, "cep_hat_bildir", new JSONObject().put("p_fcm", fcm).put("p_arar", arar), 6000); } catch (Exception e) { /* uygulama açılınca yeniden denenir */ }
    }

    static void komutSonuc(Context c, long komut, String durum) {
        JSONObject a = ayar(c);
        if (a == null) return;
        for (int i = 0; i < 2; i++) {
            try { cagir(a, "cep_komut_sonuc", new JSONObject().put("p_komut", komut).put("p_durum", durum), 4000); return; } catch (Exception e) { /* bir kez daha */ }
        }
    }

    private static String cagir(JSONObject a, String islev, JSONObject govde, int sure) throws Exception {
        HttpURLConnection b = (HttpURLConnection) new URL(a.getString("adres") + "/rest/v1/rpc/" + islev).openConnection();
        try {
            b.setConnectTimeout(sure);
            b.setReadTimeout(sure);
            b.setRequestMethod("POST");
            b.setDoOutput(true);
            b.setRequestProperty("Content-Type", "application/json");
            b.setRequestProperty("apikey", a.getString("acik"));
            byte[] g = govde.put("p_anahtar", a.getString("anahtar")).toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream o = b.getOutputStream()) { o.write(g); }
            int kod = b.getResponseCode();
            if (kod >= 500) throw new Exception("sunucu " + kod);
            if (kod == 204) return "tamam";
            if (kod != 200) return "hata-" + kod;
            byte[] t = new byte[64];
            int n = b.getInputStream().read(t);
            return new String(t, 0, Math.max(n, 0), StandardCharsets.UTF_8).replace("\"", "").trim();
        } finally { b.disconnect(); }
    }

    // WhatsApp'tan yazan kişi programdaki listeye düşer. İnternet yoksa birkaç dakika boyunca yeniden denenir.
    static void whatsapp(Context c, String numara, String ad, long zaman, JSONArray mesajlar) {
        String sonuc = "internet-yok";
        for (int i = 0; i < 8; i++) {
            JSONObject a = ayar(c);
            if (a == null) return;
            try {
                sonuc = cagir(a, "whatsapp_mesaj_yaz", new JSONObject().put("p_numara", numara == null ? JSONObject.NULL : numara).put("p_ad", ad).put("p_zaman", zaman).put("p_mesajlar", mesajlar), 8000);
                break;
            } catch (Exception e) {
                try { Thread.sleep(Math.min(60000, 2000L << i)); } catch (InterruptedException x) { break; }
            }
        }
        try { yaz(c, "whatsapp-son.txt", System.currentTimeMillis() + "|" + sonuc); } catch (Exception e) { /* yalnız bilgi */ }
    }

    static String whatsappSon(Context c) { return oku(c, "whatsapp-son.txt"); }

    static String telefonAdi() { return Build.MANUFACTURER + " " + Build.MODEL; }
}
