import { useEffect, useState } from 'react'
import { sb } from './supabase'

// Personelin yazdığı masraf merkez onaylayana kadar burada bekler; kasaya ancak onayla girer
export type MasrafOnay = { id: number; gun: string; zaman: string; tutar: number; aciklama: string | null; plasiyer_id: number; durum: 'bekliyor' | 'onaylandi' | 'reddedildi' | 'iptal'; karar_zaman: string | null; kalem: { ad: string } | null; plasiyer: { ad: string } | null }
export const ONAY_AD = { bekliyor: 'Merkez onayı bekliyor', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi', iptal: 'İptal edildi' } as const
export const ONAY_SECIM = 'id, gun, zaman, tutar, aciklama, plasiyer_id, durum, karar_zaman, kalem:masraf_kalemi(ad), plasiyer:plasiyer_id(ad)'

// Bekleyenlerin hepsi ve bugün karar verilenler. Bütün ekranlar tek listeyi ve tek bağlantıyı paylaşır.
let ortak: MasrafOnay[] = [], durdur: (() => void) | null = null
const bakanlar = new Set<(l: MasrafOnay[]) => void>()
export const onaylariYenile = async () => {
  const bugun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
  const { data, error } = await sb.from('masraf_onay').select(ONAY_SECIM).or(`durum.eq.bekliyor,karar_zaman.gte.${bugun}T00:00:00+03:00`).order('zaman')
  if (!error) { ortak = (data ?? []) as unknown as MasrafOnay[]; for (const f of bakanlar) f(ortak) }
}
export function useMasrafOnay(acik = true) {
  const [liste, setListe] = useState<MasrafOnay[]>(ortak)
  useEffect(() => {
    if (!acik) return
    bakanlar.add(setListe); setListe(ortak)
    if (!durdur) {
      void onaylariYenile()
      const t = setInterval(onaylariYenile, 60_000)
      const k = sb.channel('masraf-onay-ortak').on('postgres_changes', { event: '*', schema: 'public', table: 'masraf_onay' }, () => void onaylariYenile()).subscribe()
      durdur = () => { clearInterval(t); void sb.removeChannel(k); ortak = []; durdur = null }
    }
    return () => { bakanlar.delete(setListe); setTimeout(() => { if (!bakanlar.size) durdur?.() }, 1000) }
  }, [acik])
  return liste
}
