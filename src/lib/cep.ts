import { sb } from './supabase'

// Cepteki "Arayan Numara" uygulamasının yerel adresi. Kuruluş › Cep Telefonu Ayarı'ndan girilir, bütün bilgisayarlarda geçerlidir.
const ANAHTAR = 'cepAdresi'
export const YEREL = /^(192\.168\.\d{1,3}|10\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3})\.\d{1,3}(:\d{2,5})?$/
export const cepAdresi = () => { try { const a = localStorage.getItem(ANAHTAR) ?? ''; return YEREL.test(a) ? a : '' } catch { return '' } }
const sakla = (a: string) => { try { if (a) localStorage.setItem(ANAHTAR, a); else localStorage.removeItem(ANAHTAR) } catch { /* saklanamazsa sayfa açılınca yeniden okunur */ } }
export async function cepAdresiGetir() {
  const { data, error } = await sb.from('ayar').select('deger').eq('anahtar', 'cep_adresi').maybeSingle()
  if (!error && data) sakla(data.deger ?? '')
  return cepAdresi()
}
export async function cepAdresiKaydet(a: string) {
  const { error } = await sb.from('ayar').upsert({ anahtar: 'cep_adresi', deger: a, guncellendi: new Date().toISOString() })
  if (error) throw error
  sakla(a)
}
// Güvenli (https) sayfa yerel adrese arka planda istek atamaz; komut küçük bir pencereyle gider. false: tarayıcı pencereyi engelledi
export function cepPenceresi(adres: string, yol: string, kapanma?: number) {
  const w = window.open(`http://${adres.includes(':') ? adres : `${adres}:8780`}${yol}`, 'cepten-ara', `popup,width=300,height=150,left=${screen.availWidth - 320},top=${screen.availHeight - 210}`)
  if (!w) return false
  if (kapanma) setTimeout(() => { try { w.close() } catch { /* kullanıcı kapatmış */ } }, kapanma)
  return true
}
