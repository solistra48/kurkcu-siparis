// Müşteri ekstresi satırları ve hangi tahsilatın hangi satışı kapattığı. Düzen, MAVA için kullanılan ekstre eklentisiyle aynı.
export type EUrun = { kod: string | null; ad: string; adet: number; fiyat: number; arizali?: number | null; tutar?: number }
export type ESatir = {
  no: number; tarih: string; mava: boolean; islem: 'Sipariş' | 'Tahsilat' | 'Devir'; fis: string | null; aciklama: string | null; not: string | null; kisi: string | null
  odeme: string | null; banka: string | null; borc: number; alacak: number; bakiye: number; satirlar: EUrun[] | null
  adres_id?: number | null; adres?: { tip: string | null; metin: string | null } | null
}
// MAVA'dan gelen 2026 hareketleri "2026" başlığı altında toplanır
export type MavaOzet = { adet: number; borc: number; alacak: number; bakiye: number }
export const MAVA_YIL = '2026', BEKLEYEN = 'TAHSİLAT AYRINTISI BEKLENİYOR'
export const satirTutar = (u: EUrun) => u.tutar ?? Number(u.adet) * Number(u.fiyat)
const kurus = (n: number) => Math.round(Number(n) * 100)
// Arızalı değişim yalnız bilgi olarak yazılır, tutarı ve bakiyeyi etkilemez
export const arizaliYaz = (s: ESatir) => { const l = (s.satirlar ?? []).filter((u) => Number(u.arizali) > 0); return l.length ? `Arızalı değişim: ${l.map((u) => `${Number(u.arizali)} × ${u.ad}`).join(', ')}` : '' }
export const gunu = (s: ESatir) => s.tarih.slice(0, 10)

// Her tahsilat açık kalan en eski satıştan düşülür; önceden yatırılan para sonraki satışları kapatır.
// l: en yeni üstte. kalan: satış satırı → açık kalan kuruş; bag: tahsilat satırı → (satış satırı → kapattığı kuruş)
export function cariDagit(l: ESatir[]) {
  type Parca = { i: number; k: number }
  const kalan = new Map<number, number>(), bag = new Map<number, Map<number, number>>(), borclar: Parca[] = [], artilar: Parca[] = []
  const bagla = (t: number, s: number, k: number) => { if (t < 0 || !kalan.has(s)) return; const m = bag.get(t) ?? new Map<number, number>(); m.set(s, (m.get(s) ?? 0) + k); bag.set(t, m) }
  const devir = l.length ? kurus(l[0].bakiye) - l.reduce((t, s) => t + kurus(s.borc) - kurus(s.alacak), 0) : 0 // listede olmayan eski hareketlerden gelen
  if (devir > 0) borclar.push({ i: -1, k: devir }); else if (devir < 0) artilar.push({ i: -1, k: -devir })
  for (let i = l.length - 1; i >= 0; i--) {
    let b = kurus(l[i].borc), a = kurus(l[i].alacak)
    if (b > 0) {
      if (l[i].islem === 'Sipariş') kalan.set(i, b)
      while (b && artilar.length) { const p = artilar[0], k = Math.min(p.k, b); p.k -= k; b -= k; bagla(p.i, i, k); if (!p.k) artilar.shift() }
      if (b) borclar.push({ i, k: b })
      if (kalan.has(i)) kalan.set(i, b)
    }
    if (a > 0) {
      while (a && borclar.length) { const p = borclar[0], k = Math.min(p.k, a); p.k -= k; a -= k; bagla(i, p.i, k); if (kalan.has(p.i)) kalan.set(p.i, p.k); if (!p.k) borclar.shift() }
      if (a) artilar.push({ i, k: a })
    }
  }
  return { kalan, bag }
}

// Bağlantı çizgilerinin şeritleri: iç içe geçenler birbirini kesmesin
export type Baglanti = { tahsilat: number; satislar: Map<number, number>; ust: number; alt: number; serit: number }
export function seritle(bag: Map<number, Map<number, number>>) {
  const l: Baglanti[] = [...bag].map(([t, s]) => { const u = [t, ...s.keys()]; return { tahsilat: t, satislar: s, ust: Math.min(...u), alt: Math.max(...u), serit: 0 } }).sort((a, b) => a.ust - b.ust || b.alt - a.alt)
  const son: number[] = []
  for (const g of l) { let s = son.findIndex((x) => x < g.ust); if (s < 0) s = son.length; son[s] = g.alt; g.serit = s }
  return { l, serit: son.length }
}
