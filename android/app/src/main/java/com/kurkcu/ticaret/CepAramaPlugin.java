package com.kurkcu.ticaret;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(
    name = "CepArama",
    permissions = {
        @Permission(alias = "arama", strings = { Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_CALL_LOG }),
        @Permission(alias = "ara", strings = { Manifest.permission.CALL_PHONE }),
        @Permission(alias = "rehber", strings = { Manifest.permission.READ_CONTACTS })
    }
)
public class CepAramaPlugin extends Plugin {
    // Uygulama her açıldığında bildirim adresi tazelenir
    @Override
    public void load() { if (CepHat.ayar(getContext()) != null) bildir(null); }

    private void bildir(Runnable bitince) {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> {
                final String fcm = t.isSuccessful() ? t.getResult() : null;
                new Thread(() -> { CepHat.bildir(getContext().getApplicationContext(), fcm, CepArayici.izinVar(getContext())); if (bitince != null) bitince.run(); }).start();
            });
        } catch (Exception e) { if (bitince != null) bitince.run(); }
    }

    private boolean pilSerbest() {
        PowerManager p = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return p.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    private JSObject bilgi() {
        JSObject o = new JSObject();
        o.put("acik", CepHat.ayar(getContext()) != null);
        o.put("izin", getPermissionState("arama") == PermissionState.GRANTED);
        o.put("arar", CepArayici.izinVar(getContext()));
        o.put("pil", pilSerbest());
        o.put("son", CepHat.son(getContext()));
        o.put("whatsapp", WhatsappDinle.izinVar(getContext()));
        o.put("rehber", WhatsappDinle.rehberIzni(getContext()));
        o.put("whatsappSon", CepHat.whatsappSon(getContext()));
        o.put("telefon", CepHat.telefonAdi());
        return o;
    }

    @PluginMethod
    public void durum(PluginCall c) { c.resolve(bilgi()); }

    @PluginMethod
    public void izinIste(PluginCall c) {
        if (getPermissionState("arama") == PermissionState.GRANTED && getPermissionState("ara") == PermissionState.GRANTED) c.resolve(bilgi());
        else requestPermissionForAliases(new String[] { "arama", "ara" }, c, "izinSonuc");
    }

    @PermissionCallback
    private void izinSonuc(PluginCall c) {
        if (CepHat.ayar(getContext()) == null) c.resolve(bilgi());
        else bildir(() -> c.resolve(bilgi()));
    }

    @PluginMethod
    public void ac(PluginCall c) {
        String adres = c.getString("adres"), acik = c.getString("acik"), anahtar = c.getString("anahtar");
        if (adres == null || !adres.startsWith("https://") || acik == null || anahtar == null) { c.reject("Eksik bilgi"); return; }
        try { CepHat.kaydet(getContext(), adres, acik, anahtar); bildir(() -> c.resolve(bilgi())); } catch (Exception e) { c.reject("Telefona kaydedilemedi"); }
    }

    @PluginMethod
    public void kapat(PluginCall c) { CepHat.sil(getContext()); c.resolve(bilgi()); }

    // Pil tasarrufu uygulamayı uyutmasın: Android'in kendi onay penceresi açılır
    @SuppressLint("BatteryLife")
    @PluginMethod
    public void pilIste(PluginCall c) {
        try {
            if (!pilSerbest()) getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName())));
            c.resolve(bilgi());
        } catch (Exception e) { c.reject("Pil ayarı açılamadı"); }
    }

    // Rehberde kayıtlı kişinin numarasını bulmak için
    @PluginMethod
    public void rehberIste(PluginCall c) {
        if (getPermissionState("rehber") == PermissionState.GRANTED) c.resolve(bilgi());
        else requestPermissionForAlias("rehber", c, "rehberSonuc");
    }

    @PermissionCallback
    private void rehberSonuc(PluginCall c) { c.resolve(bilgi()); }

    // Bildirim okuma izni yalnız Android'in ayar sayfasından verilir
    @PluginMethod
    public void bildirimIzniAc(PluginCall c) {
        try { getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); c.resolve(); } catch (Exception e) { c.reject("Ayar sayfası açılamadı"); }
    }

    @PluginMethod
    public void ayarlariAc(PluginCall c) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())));
        c.resolve();
    }
}
