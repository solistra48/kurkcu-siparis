import { useEffect, useState } from 'react'
import { sb } from './supabase'
import { siparisIzle } from './canli'
import { adSoyad, dakikaGecti } from './format'

// Plasiyer başına teslim edilmemiş siparişler (arıza kaydı ve saati gelmemiş ileri tarihli sipariş sayılmaz).
// Bütün Sipariş Al kutuları tek listeyi paylaşır; sipariş gelince, teslim ya da iptal edilince kendiliğinden yenilenir.
type B = { plasiyer_id: number | null; olusturuldu: string; ileri_tarih: string | null; musteri: { ad: string | null; soyad: string | null; unvan: string | null } | null; adres: { semt: { ad: string } | null } | null }
export type Bekleyen = { adet: number; dk: number; ozet: string }
let ortak: B[] | null = null, durdur: (() => void) | null = null
const bakanlar = new Set<(l: B[] | null) => void>()
const yukle = async () => {
  const { data, error } = await sb.from('siparis').select('plasiyer_id, olusturuldu, ileri_tarih, musteri:musteri_id(ad, soyad, unvan), adres:adres_id(semt(ad))').eq('durum', 'yeni').eq('ileri_bekliyor', false).or('tip.is.null,tip.neq.ariza').order('olusturuldu')
  ortak = error ? null : (data ?? []) as unknown as B[] // alınamazsa eski sayı yanıltmasın, hiç gösterilmez
  for (const f of bakanlar) f(ortak)
}
export function useBekleyenSayilari() {
  const [liste, setListe] = useState<B[] | null>(ortak)
  useEffect(() => {
    bakanlar.add(setListe); setListe(ortak)
    if (!durdur) { void yukle(); const birak = siparisIzle({ yenile: () => void yukle() }); durdur = () => { birak(); ortak = null; durdur = null } }
    return () => { bakanlar.delete(setListe); setTimeout(() => { if (!bakanlar.size) durdur?.() }, 1000) }
  }, [])
  const [, setTik] = useState(0)
  useEffect(() => { const t = setInterval(() => setTik((x) => x + 1), 60_000); return () => clearInterval(t) }, [])
  // null: sayı bilinmiyor
  return (plasiyer: number | null): Bekleyen | null => {
    if (!liste || !plasiyer) return null
    const l = liste.filter((x) => x.plasiyer_id === plasiyer).map((x) => ({ x, dk: dakikaGecti(x.ileri_tarih && x.ileri_tarih > x.olusturuldu ? x.ileri_tarih : x.olusturuldu) })).sort((a, b) => b.dk - a.dk)
    return { adet: l.length, dk: l[0]?.dk ?? 0, ozet: l.slice(0, 15).map(({ x, dk }) => `${adSoyad(x.musteri ?? {})}${x.adres?.semt ? ` · ${x.adres.semt.ad}` : ''} · ${dk} dk`).join('\n') + (l.length > 15 ? `\n… ve ${l.length - 15} sipariş daha` : '') }
  }
}
