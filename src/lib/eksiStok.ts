import { hesapla } from './hesapla'

export type EksiDepo = { id: number; ad: string; tur: string; ana_depo: boolean; sayim_disi: boolean }
export type EksiSatir = { depo: number; urun: number; ad: string; kalan: number; kaynak: number | ''; miktar: string; secili: boolean }
export type Stoklar = Record<string, number> // "depo-ürün" → dolu

// Bütün eksiler TAŞANDEPO'dan (sayım dışı) tamamlanır: stoğu tutulmaz, her zaman gerektiği kadar verir. İstenirse satırda başka depo seçilir.
// Küsuratlı hortum yukarı yuvarlanır (fiş tam sayı).
export function eksiOner(l: { depo: number; urun: number; ad: string; kalan: number }[], depolar: EksiDepo[]): EksiSatir[] {
  const kaynak = depolar.find((d) => d.sayim_disi)?.id ?? ''
  return l.map((x) => ({ ...x, kaynak, miktar: String(Math.ceil(-x.kalan)), secili: !!kaynak }))
}

// Aynı depodan aynı depoya gidenler tek fişte toplanır
export function eksiFisleri(l: EksiSatir[]) {
  const f = new Map<string, { kaynak: number | ''; depo: number; satirlar: { urun_id: number; durum: 'dolu'; miktar: number }[] }>()
  for (const s of l) {
    const a = `${s.kaynak}-${s.depo}`
    if (!f.has(a)) f.set(a, { kaynak: s.kaynak, depo: s.depo, satirlar: [] })
    f.get(a)!.satirlar.push({ urun_id: s.urun, durum: 'dolu', miktar: hesapla(s.miktar) ?? 0 })
  }
  return [...f.values()]
}
