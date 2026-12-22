import { hesapla } from './hesapla'

export type EksiDepo = { id: number; ad: string; tur: string; ana_depo: boolean; sayim_disi: boolean }
export type EksiSatir = { depo: number; urun: number; ad: string; kalan: number; kaynak: number | ''; miktar: string; secili: boolean }
export type Stoklar = Record<string, number> // "depo-ürün" → dolu

// Her eksi için karşılayacak depoyu önerir: yalnız ana depo ve araçlarından, en çok olandan.
// Orada yeterli yoksa boş bırakılır; bir plasiyerin deposundan kendiliğinden mal düşülmez, kaynağı kullanıcı seçer. Küsuratlı hortum yukarı yuvarlanır (fiş tam sayı).
export function eksiOner(l: { depo: number; urun: number; ad: string; kalan: number }[], stok: Stoklar, depolar: EksiDepo[]): EksiSatir[] {
  const kalan = { ...stok }
  return l.map((x) => {
    const m = Math.ceil(-x.kalan), k = (d: EksiDepo) => kalan[`${d.id}-${x.urun}`] ?? 0
    const uygun = depolar.filter((d) => d.id !== x.depo && d.ana_depo && !d.sayim_disi && k(d) >= m).sort((a, b) => k(b) - k(a))[0]
    if (uygun) kalan[`${uygun.id}-${x.urun}`] = k(uygun) - m
    return { ...x, kaynak: uygun?.id ?? '', miktar: String(m), secili: !!uygun }
  })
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
