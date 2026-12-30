// Firebase anlık bildirim: telefon kaydolur, adresini (token) sunucuya hangi plasiyeri dinlediğiyle bildirir.
// Uygulama kapalıyken bile bildirim gelir. google-services.json olmadan derlenen APK'da sessizce devre dışı kalır.
import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { sb } from './supabase'
import { bildirimLog, bildirimGoster, bip, APK_SURUMU } from './bildirim'

export const PUSH_VAR = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('PushNotifications')
let token: string | null = null
let kuruldu = false

export function usePushBildirim(plasiyer: number | null, acSiparisler: () => void) {
  useEffect(() => {
    if (!PUSH_VAR) return
    const kaydet = () => { if (token) void sb.rpc('cihaz_kaydet', { p_token: token, p_plasiyer: plasiyer, p_surum: APK_SURUMU }).then(({ error }) => { if (error) void bildirimLog('push_kayit_hatasi', { hata: error.message }) }) }
    if (!kuruldu) {
      kuruldu = true
      void (async () => {
        try {
          if (APK_SURUMU < 2) await PushNotifications.createChannel({ id: 'siparis', name: 'Siparişler ve arızalar', description: 'Yeni sipariş, arıza ve talep bildirimleri', importance: 5, visibility: 1, vibration: true, lights: true })
          await PushNotifications.addListener('registration', (t) => { token = t.value; kaydet(); void bildirimLog('push_kayit', { token: t.value.slice(0, 12) }) })
          await PushNotifications.addListener('registrationError', (e) => { void bildirimLog('push_kayit_hatasi', { hata: JSON.stringify(e) }) })
          // Uygulama açıkken Android anlık bildirimi kendisi göstermez. Yeni siparişi useYeniKayitUyarisi gösterir, "tekrar aradı"yı burası.
          await PushNotifications.addListener('pushNotificationReceived', (b) => {
            if (b.data?.tip === 'mola') { bip(); void bildirimGoster(b.title ?? 'Yeni siparişler', b.body ?? '', 'mola'); return }
            if (b.data?.tip === 'mesaj') { bip(); void bildirimGoster(b.title ?? 'Merkezden mesaj', b.body ?? '', 'mesaj'); return }
            if (b.data?.tip !== 'tekrar') return
            bip('arp'); void bildirimGoster(b.title ?? 'Müşteri tekrar aradı', b.body ?? '', `ara-${b.data.siparis_id}`)
          })
          await PushNotifications.addListener('pushNotificationActionPerformed', (a) => { if (a.notification.data?.tip !== 'mesaj') acSiparisler() })
          let izin = (await PushNotifications.checkPermissions()).receive
          if (izin !== 'granted') izin = (await PushNotifications.requestPermissions()).receive
          if (izin === 'granted') await PushNotifications.register()
          else void bildirimLog('push_izin_yok', { izin })
        } catch (e) { void bildirimLog('push_hata', { hata: String(e) }) }
      })()
    } else kaydet()
  }, [plasiyer]) // eslint-disable-line react-hooks/exhaustive-deps
}
