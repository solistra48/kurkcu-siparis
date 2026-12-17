import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

declare const __SURUM__: string
const UYGULAMA = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LocalNotifications')

// Telefon, dokunulmadan ses çalmaya izin vermez: ilk dokunuşta ses motorunu aç
if (typeof window !== 'undefined') {
  const ac = () => { try { ses ??= new AudioContext(); void ses.resume() } catch { /* ses yok */ } }
  addEventListener('pointerdown', ac, { passive: true }); addEventListener('keydown', ac)
}

// Ekran açıkken uyarı: kısa ses + telefon titreşimi + (izin verildiyse) tarayıcı bildirimi.
export const GECIKME_DK = 45

let ses: AudioContext | null = null
export function bip() {
  try {
    ses ??= new AudioContext()
    const o = ses.createOscillator(), g = ses.createGain()
    o.type = 'sine'; o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, ses.currentTime)
    g.gain.exponentialRampToValueAtTime(0.4, ses.currentTime + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, ses.currentTime + 0.5)
    o.connect(g).connect(ses.destination); o.start(); o.stop(ses.currentTime + 0.55)
    setTimeout(() => { o.frequency.value = 660 }, 180)
  } catch { /* ses çalınamadı */ }
  try { navigator.vibrate?.([200, 100, 200]) } catch { /* titreşim yok */ }
}

export function bildirimDestekli() { return UYGULAMA || typeof Notification !== 'undefined' }

export function useBildirimIzni() {
  const [izin, setIzin] = useState<string>(() => (UYGULAMA ? 'default' : typeof Notification !== 'undefined' ? Notification.permission : 'denied'))
  useEffect(() => { if (UYGULAMA) LocalNotifications.checkPermissions().then((p) => setIzin(p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'default')).catch(() => {}) }, [])
  const iste = async () => {
    if (UYGULAMA) { const p = await LocalNotifications.requestPermissions(); setIzin(p.display === 'granted' ? 'granted' : 'denied') }
    else if (typeof Notification !== 'undefined') setIzin(await Notification.requestPermission())
  }
  return { izin, iste }
}

// Teşhis kaydı: bildirimin hangi adımda takıldığını görmek için
export async function bildirimLog(olay: string, ayrinti: Record<string, unknown> = {}) {
  try {
    const { sb } = await import('./supabase')
    await sb.from('bildirim_log').insert({ olay, ayrinti: { ...ayrinti, uygulama: UYGULAMA, native: Capacitor.isNativePlatform(), eklenti: Capacitor.isPluginAvailable('LocalNotifications'), gorunur: document.visibilityState } })
  } catch { /* kayıt yazılamadı */ }
}

// Telefon uygulamasında gerçek Android bildirimi, tarayıcıda web bildirimi.
// Ayrı, yüksek öncelikli kanal: ekranın üstünde açılır, ses ve titreşimle gelir.
let kanalHazir: Promise<void> | null = null
function kanal() {
  kanalHazir ??= LocalNotifications.createChannel({ id: 'siparis', name: 'Siparişler ve arızalar', description: 'Yeni sipariş, arıza ve talep bildirimleri', importance: 5, visibility: 1, vibration: true, lights: true })
    .catch((e) => { void bildirimLog('kanal_hatasi', { hata: String(e) }) })
  return kanalHazir
}
let bildirimNo = Math.floor(Date.now() / 1000) % 100000
export async function bildirimGoster(baslik: string, metin: string, anahtar?: string, no?: number) {
  try {
    if (UYGULAMA) {
      let izin = (await LocalNotifications.checkPermissions()).display
      if (izin !== 'granted') izin = (await LocalNotifications.requestPermissions()).display
      await kanal()
      const id = no ?? ++bildirimNo
      const sonuc = await LocalNotifications.schedule({ notifications: [{ id, title: baslik, body: metin, largeBody: metin, channelId: 'siparis', autoCancel: true, extra: { anahtar } }] })
      void bildirimLog('gonderildi', { anahtar, izin, sonuc })
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(baslik, { body: metin, tag: anahtar })
      void bildirimLog('web_gonderildi', { anahtar })
    } else void bildirimLog('gonderilemedi', { anahtar, sebep: 'izin yok / destek yok' })
  } catch (e) { void bildirimLog('hata', { anahtar, hata: String(e) }) }
}

export type Uyari = { anahtar: string; baslik: string; metin: string }

// Yeni çıkan uyarılar için bir kez ses/bildirim. İlk yüklemede var olanlar sessizce kabul edilir.
export function useUyariSesi(uyarilar: Uyari[] | null) {
  const gorulen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!uyarilar) return // liste daha yüklenmedi: ilk gelen liste "zaten görülmüş" sayılsın
    if (!gorulen.current) { gorulen.current = new Set(uyarilar.map((u) => u.anahtar)); return }
    const yeni = uyarilar.filter((u) => !gorulen.current!.has(u.anahtar))
    if (!yeni.length) return
    yeni.forEach((u) => gorulen.current!.add(u.anahtar))
    bip()
    for (const u of yeni.slice(0, 3)) void bildirimGoster(u.baslik, u.metin, u.anahtar)
  }, [uyarilar])
}

// Siparişten uyarı listesi: 45 dk'yı geçenler ve tekrar arayanlar
export function siparisUyarilari(liste: { id: number; durum: string; olusturuldu: string; ileri_tarih: string | null; musteri: string; plasiyer?: string | null; tekrar_arama?: number; son_arama?: string | null }[]): Uyari[] {
  const simdi = Date.now()
  const u: Uyari[] = []
  for (const s of liste) {
    if (s.durum !== 'yeni' && s.durum !== 'yolda') continue
    const bas = Math.max(new Date(s.olusturuldu).getTime(), s.ileri_tarih ? new Date(s.ileri_tarih).getTime() : 0)
    const dk = Math.floor((simdi - bas) / 60000)
    if (dk >= GECIKME_DK) u.push({ anahtar: `gec-${s.id}`, baslik: `${GECIKME_DK} dakika geçti`, metin: `${s.musteri}${s.plasiyer ? ` · ${s.plasiyer}` : ''} · ${dk} dk` })
    if (s.tekrar_arama && s.son_arama) u.push({ anahtar: `ara-${s.id}-${s.son_arama}`, baslik: 'Müşteri tekrar aradı', metin: `${s.musteri}${s.plasiyer ? ` · ${s.plasiyer}` : ''}` })
  }
  return u
}

// Uygulama hangi ekranda olursa olsun: plasiyere yeni sipariş / arıza düşünce ses + bildirim
export function useYeniKayitUyarisi(plasiyer: number | null) {
  useEffect(() => {
    let gorulen: Set<number> | null = null
    let iptal = false
    void bildirimLog('kanca', { plasiyer, surum: __SURUM__ })
    const kontrol = async () => {
      const { sb } = await import('./supabase')
      let q = sb.from('siparis').select('id, tip, notlar, musteri:musteri_id(ad, soyad, unvan), satirlar:siparis_satir(adet, urun:urun_id(ad))').in('durum', ['yeni', 'yolda'])
        .gte('olusturuldu', new Date(Date.now() - 2 * 864e5).toISOString())
      if (plasiyer) q = q.eq('plasiyer_id', plasiyer)
      const { data, error } = await q
      if (error) { void bildirimLog('sorgu_hatasi', { hata: error.message }); return }
      if (iptal || !data) return
      const liste = (data as unknown as { id: number; tip: string; notlar: string | null; musteri: { ad: string | null; soyad: string | null; unvan: string | null } | null; satirlar: { adet: number; urun: { ad: string } | null }[] }[])
        .map((x) => ({ ...x, urunler: (x.satirlar ?? []).map((s) => `${Number(s.adet)} × ${s.urun?.ad ?? ''}`).join(', ') }))
      if (!gorulen) { gorulen = new Set(liste.map((x) => x.id)); void bildirimLog('basladi', { plasiyer, bekleyen: liste.length }); return }
      const yeni = liste.filter((x) => !gorulen!.has(x.id))
      if (!yeni.length) return
      yeni.forEach((x) => gorulen!.add(x.id))
      void bildirimLog('yeni_kayit', { plasiyer, idler: yeni.map((x) => x.id) })
      if (UYGULAMA && document.visibilityState !== 'visible' && Capacitor.isPluginAvailable('PushNotifications')) return // arka planda: Firebase bildirimi gelir
      bip()
      for (const x of yeni.slice(0, 3)) {
        const ad = [x.musteri?.ad, x.musteri?.soyad].filter(Boolean).join(' ') || x.musteri?.unvan || ''
        void bildirimGoster(x.tip === 'ariza' ? '⚠ Yeni arıza kaydı' : `Yeni sipariş · ${ad}`, x.tip === 'ariza' ? `${ad} · ${x.notlar ?? ''}`.slice(0, 140) : (x.urunler || ad), `yeni-${x.id}`, x.id % 2_000_000_000)
      }
    }
    kontrol()
    let kanal: { unsubscribe: () => void } | null = null
    import('./supabase').then(({ sb }) => {
      if (iptal) return
      const k = sb.channel(`yeni-kayit-${plasiyer ?? 'hepsi'}`).on('postgres_changes', { event: '*', schema: 'public', table: 'siparis' }, () => { void kontrol() })
        .subscribe((durum) => { if (durum !== 'SUBSCRIBED') void bildirimLog('canli_baglanti', { durum }) })
      kanal = { unsubscribe: () => { sb.removeChannel(k) } }
    })
    // Canlı bağlantı koparsa da en geç 10 sn içinde yakalansın; uygulama öne gelince hemen bak
    const t = setInterval(kontrol, 10_000)
    const gorunur = () => { if (document.visibilityState === 'visible') void kontrol() }
    document.addEventListener('visibilitychange', gorunur)
    return () => { iptal = true; clearInterval(t); document.removeEventListener('visibilitychange', gorunur); kanal?.unsubscribe() }
  }, [plasiyer])
}
