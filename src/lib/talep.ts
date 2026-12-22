import { sb } from './supabase'

export type TalepSatir = { urun_id: number; istenen: number; verilen: number | null; urun: { ad: string; sira: number } | null }
export type Talep = {
  id: number; plasiyer_id: number; depo_id: number; gun: string; durum: string; acil: boolean; notu: string | null
  zaman: string; cevap_notu: string | null; karsilama_zamani: string | null
  plasiyer: { ad: string } | null; depo: { ad: string } | null; satirlar: TalepSatir[]
}
export const TALEP_DURUM: Record<string, [string, string]> = {
  bekliyor: ['Bekliyor', 'var(--turuncu)'], karsilandi: ['Karşılandı', 'var(--yesil)'], kismi: ['Kısmen karşılandı', 'var(--mavi)'],
  reddedildi: ['Reddedildi', 'var(--kirmizi)'], iptal: ['İptal', 'var(--soluk)'],
}
export const TALEP_SECIM = 'id, plasiyer_id, depo_id, gun, durum, acil, notu, zaman, cevap_notu, karsilama_zamani, plasiyer(ad), depo(ad), satirlar:talep_satir(urun_id, istenen, verilen, urun(ad, sira))'
export const talepSirala = (t: Talep) => ({ ...t, satirlar: [...t.satirlar].sort((a, b) => (a.urun?.sira ?? 0) - (b.urun?.sira ?? 0)) })

export async function talepleriGetir(f: { plasiyer?: number | null; bekleyen?: boolean; gun?: number }) {
  let q = sb.from('talep').select(TALEP_SECIM).order('zaman', { ascending: false })
  if (f.plasiyer) q = q.eq('plasiyer_id', f.plasiyer)
  if (f.bekleyen) q = q.eq('durum', 'bekliyor')
  else q = q.gte('zaman', new Date(Date.now() - (f.gun ?? 7) * 864e5).toISOString())
  const { data, error } = await q.limit(200)
  if (error) throw error
  return ((data ?? []) as unknown as Talep[]).map(talepSirala)
}
