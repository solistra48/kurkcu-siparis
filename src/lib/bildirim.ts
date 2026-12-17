import { useEffect, useRef, useState } from 'react'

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

export function bildirimDestekli() { return typeof Notification !== 'undefined' }

export function useBildirimIzni() {
  const [izin, setIzin] = useState(() => (bildirimDestekli() ? Notification.permission : 'denied'))
  const iste = async () => { if (bildirimDestekli()) setIzin(await Notification.requestPermission()) }
  return { izin, iste }
}

export type Uyari = { anahtar: string; baslik: string; metin: string }

// Yeni çıkan uyarılar için bir kez ses/bildirim. İlk yüklemede var olanlar sessizce kabul edilir.
export function useUyariSesi(uyarilar: Uyari[]) {
  const gorulen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!gorulen.current) { gorulen.current = new Set(uyarilar.map((u) => u.anahtar)); return }
    const yeni = uyarilar.filter((u) => !gorulen.current!.has(u.anahtar))
    if (!yeni.length) return
    yeni.forEach((u) => gorulen.current!.add(u.anahtar))
    bip()
    if (bildirimDestekli() && Notification.permission === 'granted') {
      for (const u of yeni.slice(0, 3)) {
        try { new Notification(u.baslik, { body: u.metin, tag: u.anahtar }) } catch { /* bazı telefonlarda sayfadan bildirim açılamaz */ }
      }
    }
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
