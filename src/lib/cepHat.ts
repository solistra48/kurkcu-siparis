import { Capacitor, registerPlugin } from '@capacitor/core'
import { sb, hataKaydet, SUPABASE_KEY, SUPABASE_URL } from './supabase'

// ---- Telefon tarafı: uygulamanın içindeki arama eklentisi (1.3 ve sonrası APK) ----
export type HatDurumu = { acik: boolean; izin: boolean; pil: boolean; son: string; telefon: string }
type Eklenti = {
  durum(): Promise<HatDurumu>; izinIste(): Promise<HatDurumu>; pilIste(): Promise<HatDurumu>; kapat(): Promise<HatDurumu>; ayarlariAc(): Promise<void>
  ac(b: { adres: string; acik: string; anahtar: string }): Promise<HatDurumu>
}
export const CepArama = registerPlugin<Eklenti>('CepArama')
export const aramaEklentisiVar = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CepArama')

export async function hattiBagla(telefon: string) {
  const { data, error } = await sb.rpc('cep_hat_bagla', { p_ad: telefon })
  if (error) throw error
  return CepArama.ac({ adres: SUPABASE_URL, acik: SUPABASE_KEY, anahtar: data as string })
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
