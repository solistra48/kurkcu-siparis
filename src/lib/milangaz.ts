import { useSyncExternalStore } from 'react'

// Milangaz SMS şifresi ve DNA Tech onayı. Bu siteler başka sayfadan yönetilemediği için işi Firefox'taki
// "Mava Milangaz Bağlantısı" eklentisi (1.8.0 ve sonrası) yapar; program yalnız isteği iletir ve sonucu gösterir.
export type MilangazDurum = { telefon: string; ad?: string; is: 'sifre' | 'onay'; metin: string; bitti: boolean; hata: boolean; kod?: string }
let durum: MilangazDurum | null = null
let hazir = false
let sayac = 0 // yalnız hazir değişince de ekran yenilensin
let bekci = 0
const dinleyen = new Set<() => void>()
const haber = () => { sayac++; dinleyen.forEach((f) => f()) }
const yaz = (d: MilangazDurum | null) => {
  clearTimeout(bekci); durum = d
  // Eklenti en geç 180 saniyede sonuç verir
  if (d && !d.bitti) bekci = window.setTimeout(() => yaz({ ...d, bitti: true, hata: true, metin: d.is === 'sifre' ? 'Sonuç gelmedi. Yeniden istemeden önce müşteriye SMS gelip gelmediğini sorun.' : 'Sonuç gelmedi. Yeniden göndermeden önce DNA Tech kayıtlarına bakın.' }), 200_000)
  haber()
}
export const cep10 = (n: string) => { const d = n.replace(/\D/g, '').slice(-10); return /^5\d{9}$/.test(d) ? d : '' }
const gonder = (m: object) => window.postMessage({ kurkcuMilangaz: 'site', ...m }, location.origin)

window.addEventListener('message', (e: MessageEvent) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.kurkcuMilangaz !== 'eklenti') return
  const m = e.data as { tip: string; durum?: { phone?: string; context?: string; text?: string; failed?: boolean; final?: boolean } | null; hata?: string }
  if (!hazir) { hazir = true; haber() }
  if (m.tip === 'RED' && durum && !durum.bitti) yaz({ ...durum, metin: m.hata || 'Eklenti isteği almadı.', bitti: true, hata: true })
  const y = m.tip === 'DURUM' || m.tip === 'HAZIR' ? m.durum : null
  if (y?.phone && y.text) {
    const is = y.context === 'DNA Tech' ? 'onay' : 'sifre'
    yaz({ telefon: y.phone, ad: durum?.telefon === y.phone ? durum.ad : undefined, is, metin: y.text, bitti: y.final !== false, hata: !!y.failed, kod: durum?.telefon === y.phone && durum.is === is ? durum.kod : undefined })
  }
})
gonder({ tip: 'SOR' })

const basla = async (d: MilangazDurum, m: object) => {
  if (durum && !durum.bitti) return
  if (!hazir) { gonder({ tip: 'SOR' }); await new Promise((r) => setTimeout(r, 600)) } // eklenti sayfa açıldıktan sonra kurulmuş olabilir
  if (!hazir) { yaz({ ...d, bitti: true, hata: true, metin: 'Milangaz eklentisi bulunamadı. Firefox\'ta 1.8.0 ya da daha yeni sürümü kurulu olmalı; kurduysanız sayfayı yenileyin.' }); return }
  yaz(d); gonder(m)
}
export const sifreIste = (telefon: string, ad: string, adres: string) => basla({ telefon, ad, is: 'sifre', metin: 'Milangaz hazırlanıyor…', bitti: false, hata: false }, { tip: 'SIFRE', payload: { phone: telefon, name: ad, address: adres } })
export const kodOnayla = (telefon: string, kod: string, ad = '') => basla({ telefon, ad, is: 'onay', metin: 'DNA Tech hazırlanıyor…', bitti: false, hata: false, kod }, { tip: 'ONAY', payload: { phone: telefon, code: kod } })
export function useMilangaz() { useSyncExternalStore((f) => { dinleyen.add(f); return () => dinleyen.delete(f) }, () => sayac); return durum }
