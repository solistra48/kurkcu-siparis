import { Capacitor, registerPlugin } from '@capacitor/core'
import { sb, hataKaydet, SUPABASE_KEY, SUPABASE_URL } from './supabase'

// ---- Telefon tarafı: uygulamanın içindeki arama eklentisi (1.3 ve sonrası APK) ----
export type HatDurumu = { acik: boolean; izin: boolean; arar?: boolean; pil: boolean; son: string; telefon: string; whatsapp?: boolean; rehber?: boolean; whatsappSon?: string }
type Eklenti = {
  durum(): Promise<HatDurumu>; izinIste(): Promise<HatDurumu>; pilIste(): Promise<HatDurumu>; kapat(): Promise<HatDurumu>; ayarlariAc(): Promise<void>; rehberIste(): Promise<HatDurumu>; bildirimIzniAc(): Promise<void>
  ac(b: { adres: string; acik: string; anahtar: string }): Promise<HatDurumu>
}
export const CepArama = registerPlugin<Eklenti>('CepArama')
export const aramaEklentisiVar = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CepArama')

export async function hattiBagla(telefon: string) {
  const { data, error } = await sb.rpc('cep_hat_bagla', { p_ad: telefon })
  if (error) throw error
  return CepArama.ac({ adres: SUPABASE_URL, acik: SUPABASE_KEY, anahtar: data as string })
}

// ---- Bilgisayar tarafı: programdan cep ile arama ----
const ARAR = 'cepHatArar'
// Arama yapacak telefon bağlı mı (her bilgisayarda açılışta öğrenilir)
export const hatArar = () => { try { return localStorage.getItem(ARAR) === '1' } catch { return false } }
export async function hatArarGetir() {
  const { data, error } = await sb.from('cep_hat').select('id').eq('arar', true).limit(1)
  if (!error) try { if (data.length) localStorage.setItem(ARAR, '1'); else localStorage.removeItem(ARAR) } catch { /* saklanamaz */ }
  return hatArar()
}
const SONUC: Record<string, string> = {
  ariyor: 'Telefon arıyor', dokun: 'Telefonda çıkan "Ara" bildirimine dokunun', mesgul: 'Telefon şu an görüşmede', 'izin-yok': 'Telefonda arama izni yok. Uygulamada "Telefon bağlantısı"nı açıp izin verin',
  gec: 'Komut telefona geç ulaştı, yeniden basın', ulasilamadi: 'Telefona ulaşılamadı. Telefonda uygulamayı bir kez açın',
}
// Komutu gönderir, telefonun cevabını en çok 12 saniye bekler
export async function hattanAra(no: string): Promise<{ oldu: boolean; mesaj: string }> {
  const { data, error } = await sb.functions.invoke('cepten-ara', { body: { no } })
  if (error) { hataKaydet(error); return { oldu: false, mesaj: 'Komut gönderilemedi, internet bağlantısını kontrol edin' } }
  const r = data as { hata?: string; komut?: number }
  if (r.hata) { void hatArarGetir(); return { oldu: false, mesaj: r.hata } }
  for (let i = 0; i < 12; i++) {
    await new Promise((c) => setTimeout(c, 1000))
    const { data: k } = await sb.from('cep_komut').select('durum').eq('id', r.komut!).maybeSingle()
    if (k && k.durum !== 'gonderildi') return { oldu: k.durum === 'ariyor', mesaj: SONUC[k.durum] ?? k.durum }
  }
  return { oldu: false, mesaj: 'Telefon cevap vermedi. Açık ve internete bağlı olmalı' }
}

// ---- Bilgisayar tarafı: cebe gelen arama bu bilgisayarda açılsın mı ----
const KAPALI = 'cepHatKapali', SON = 'cepHatSon'
export const buradaAcilir = () => { try { return localStorage.getItem(KAPALI) !== '1' } catch { return true } }
export const buradaAcilsin = (v: boolean) => { try { if (v) localStorage.removeItem(KAPALI); else localStorage.setItem(KAPALI, '1') } catch (e) { hataKaydet(e) } }

// Canlı gelir; bağlantı koptuysa yeniden bağlanınca son bir dakikada kaçan aramalar da alınır.
// Alınan son aramanın numarası saklanır: sayfa yenilenince kapatılmış kutu yeniden açılmaz.
export function cepHatDinle(al: (no: string) => void) {
  let son = 0, bitti = false
  try { son = Number(localStorage.getItem(SON)) || 0 } catch { /* saklanamaz */ }
  const isle = (x: { id: number; numara: string }) => {
    if (bitti || x.id <= son) return
    son = x.id
    try { localStorage.setItem(SON, String(son)) } catch { /* saklanamaz */ }
    if (buradaAcilir()) al(x.numara)
  }
  const kacan = () => sb.from('arama').select('id, numara').eq('hat', 'uygulama').gt('id', son).gte('zaman', new Date(Date.now() - 60000).toISOString()).order('id')
    .then(({ data, error }) => { if (error) hataKaydet(error); else data.forEach(isle) })
  const k = sb.channel(`cep-hat-${Math.random()}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'arama', filter: 'hat=eq.uygulama' }, (o) => isle(o.new as { id: number; numara: string }))
    .subscribe((d) => { if (d === 'SUBSCRIBED') void kacan() })
  return () => { bitti = true; sb.removeChannel(k) }
}
