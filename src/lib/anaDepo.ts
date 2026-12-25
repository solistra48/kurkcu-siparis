import { tupSira } from './tup'

export type AnaDurum = { depo_id: number; urun_id: number; beklenen_dolu: number; sayilan_dolu: number | null }
export const ANA_BOYLAR = ['2', '12', '24', '45', 'DAM']
export const boyAd = (b: string) => (b === 'DAM' ? 'Damacana' : `${b} KG`)
// Ana deponun dolusu: bilgisayarda teyit edilen (tiklenen ya da düzeltilen) araç ve depoların toplamı
export const anaDolu = (l: AnaDurum[], tikli: Set<number>, urun: Map<number, string>) => [...urun].sort((a, b) => tupSira(a[1]) - tupSira(b[1]))
  .map(([id, ad]) => ({ id, ad, dolu: l.filter((x) => x.urun_id === id && tikli.has(x.depo_id)).reduce((t, x) => t + (x.sayilan_dolu ?? x.beklenen_dolu), 0) })).filter((x) => x.dolu)
