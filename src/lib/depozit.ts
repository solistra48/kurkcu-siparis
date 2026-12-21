// Depozito ürünü ile tüpün eşleşmesi; sunucudaki depozit_mi / tup_boyu / tup_cinsi ile aynı kural
const duz = (ad: string) => ad.toUpperCase().replace(/[İıi]/g, 'I').normalize('NFD').replace(/\u0307/g, '')
export const depozitMi = (ad: string) => /DEPOZIT|POLIKARBON DAMACANA/.test(duz(ad)) && !/IADE/.test(duz(ad))
export const iadeMi = (ad: string) => /IADE/.test(duz(ad)) && /DEPOZIT|POLIKARBON DAMACANA/.test(duz(ad))
export const tupBoyu = (ad: string) => (/DAMACANA/.test(duz(ad)) ? 'DAM' : /(\d+) *KG/.exec(duz(ad))?.[1] ?? '')
export const tupCinsi = (ad: string) => /MARIN|IZOMAX/.exec(duz(ad))?.[0] ?? ''

// Siparişteki her depozito hangi tüpün boşunu düşürür: { satır id: depozitli adet }
export function depozitDagit(tupler: { id: number; ad: string; adet: number }[], depozitler: { ad: string; adet: number }[]) {
  const pay: Record<number, number> = {}
  for (const d of [...depozitler].sort((a, b) => Number(!!tupCinsi(b.ad)) - Number(!!tupCinsi(a.ad)))) {
    let kalan = d.adet
    for (const t of tupler.filter((x) => tupBoyu(x.ad) === tupBoyu(d.ad)).sort((a, b) => Number(tupCinsi(b.ad) === tupCinsi(d.ad)) - Number(tupCinsi(a.ad) === tupCinsi(d.ad)) || a.id - b.id)) {
      const al = Math.min(kalan, t.adet - (pay[t.id] ?? 0))
      if (al > 0) { pay[t.id] = (pay[t.id] ?? 0) + al; kalan -= al }
    }
  }
  return pay
}

// Tüpün depozito ürünü: aynı boy, varsa aynı cins (izomax, marin), yoksa düz olan
export function depozitBul<T extends { ad: string }>(tup: string, urunler: T[]): T | undefined {
  const l = urunler.filter((x) => depozitMi(x.ad) && tupBoyu(x.ad) !== '' && tupBoyu(x.ad) === tupBoyu(tup))
  return l.find((x) => tupCinsi(x.ad) === tupCinsi(tup)) ?? l.find((x) => !tupCinsi(x.ad))
}
