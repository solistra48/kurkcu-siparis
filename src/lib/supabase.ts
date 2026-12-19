import { createClient } from '@supabase/supabase-js'

// Herkese açık (publishable) anahtar: veriler giriş ve satır güvenliği (RLS) ile korunur.
export const SUPABASE_URL = 'https://cmxqrhcakbifevavgtff.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_S7hj2Kn-cWeyszRfVOB5jQ_Ddtzr3bb'

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
})

// Kullanıcı adı ile giriş: Supabase e-posta istediği için iç adrese çevrilir
export const kullaniciEposta = (ad: string) =>
  `${ad.trim().toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9._-]/g, '')}@kurkcu.example`

// Son hataları "Sorun bildir" için sakla
export const sonHatalar: string[] = []
export function hataKaydet(h: unknown) {
  const metin = h instanceof Error ? `${h.message}\n${h.stack ?? ''}` : typeof h === 'string' ? h : JSON.stringify(h)
  sonHatalar.unshift(`${new Date().toLocaleTimeString('tr-TR')} ${metin}`.slice(0, 1500))
  sonHatalar.length = Math.min(sonHatalar.length, 10)
}
window.addEventListener('error', (e) => hataKaydet(e.error ?? e.message))
window.addEventListener('unhandledrejection', (e) => hataKaydet(e.reason))

export async function sorunBildir(ekran: string, aciklama: string) {
  const { error } = await sb.from('sorun_kaydi').insert({
    ekran, aciklama, hata: sonHatalar.join('\n---\n') || null,
    ayrinti: { adres: location.href, tarayici: navigator.userAgent, ekran: `${innerWidth}x${innerHeight}` },
  })
  if (error) throw error
}
