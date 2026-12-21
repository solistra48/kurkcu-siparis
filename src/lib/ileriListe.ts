import { useSyncExternalStore } from 'react'
import { sb, hataKaydet } from './supabase'
import { siparisIzle } from './canli'
import { hataMetni } from './format'

export type IleriKayit = {
  id: number; fis_no: number; ileri_tarih: string; ileri_otomatik: boolean; mola_bekliyor: boolean; notlar: string | null; odeme_durumu: string; alan_kullanici: string | null; arayan_numara: string | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null; telefonlar: { numara: string; ana: boolean }[] } | null; adres: { metin: string | null; semt: { ad: string } | null } | null; plasiyer: { ad: string } | null
  satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[]
}

// Saati gelmemiş ileri tarihli siparişler. Üst menüdeki düğme, Sipariş Al'daki sayı ve pencere aynı listeyi paylaşır, canlı yenilenir.
type Durum = { liste: IleriKayit[] | null; hata: string; adlar: Record<string, string> } // adlar: siparişi ekleyen kullanıcılar
let durum: Durum = { liste: null, hata: '', adlar: {} }
let birak: (() => void) | null = null, sira = 0
const dinleyen = new Set<() => void>()
export async function ileriYenile() {
  const no = ++sira
  const { data, error } = await sb.from('siparis').select('id, fis_no, ileri_tarih, ileri_otomatik, mola_bekliyor, notlar, odeme_durumu, alan_kullanici, arayan_numara, musteri:musteri_id(ad, soyad, unvan, telefonlar:musteri_telefon(numara, ana)), adres:adres_id(metin, semt(ad)), plasiyer:plasiyer_id(ad), satirlar:siparis_satir(adet, birim_fiyat, urun:urun_id(ad))')
    .eq('ileri_bekliyor', true).in('durum', ['yeni']).order('ileri_tarih')
  if (no !== sira) return // daha yeni bir istek var
  if (error) hataKaydet(error)
  let adlar = durum.adlar
  if (data?.some((k) => k.alan_kullanici && !adlar[k.alan_kullanici])) {
    const p = await sb.from('personel').select('user_id, ad')
    if (no !== sira) return
    if (p.data) adlar = Object.fromEntries(p.data.map((x) => [x.user_id as string, x.ad as string]))
  }
  durum = error ? { ...durum, hata: hataMetni(error) } : { liste: (data ?? []) as unknown as IleriKayit[], hata: '', adlar }
  dinleyen.forEach((f) => f())
}
const abone = (f: () => void) => {
  dinleyen.add(f)
  if (!birak) { birak = siparisIzle({ yenile: () => void ileriYenile() }); void ileriYenile() }
  return () => {
    dinleyen.delete(f)
    if (!dinleyen.size) { birak?.(); birak = null; sira++; durum = { liste: null, hata: '', adlar: {} } } // çıkış yapılınca liste kalmasın
  }
}
export const useIleriListe = () => useSyncExternalStore(abone, () => durum)
