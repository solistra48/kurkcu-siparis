import { gunu, type ESatir } from './ekstre'
import { tahminEt } from './cariYas'

// Ortalama kullanım süresi: müşteri ortalama kaç günde bir tüp, kaç günde bir su alıyor (iki alış arasındaki günlerin ortalaması)
export type Kullanim = { ad: 'Tüp' | 'Su'; gun: number | null; belirsiz: number; alis: number; adet: number; ilk: string; son: string; tahmini: boolean }
const buyuk = (ad: string) => ad.trim().toLocaleUpperCase('tr-TR')
// enAz: ürünü yazmayan satışta bundan küçük tutar o ürün olamaz. Depozito ve boş damacana ikisine de girmez
const TURLER = [
  { ad: 'Tüp', uyar: (u: string) => /^\d+\s*KG .*TÜP$/.test(buyuk(u)), enAz: 700 },
  { ad: 'Su', uyar: (u: string) => / SU$/.test(buyuk(u)), enAz: 100 },
] as const

function hesapla(l: ESatir[], { ad, uyar, enAz }: (typeof TURLER)[number]): Kullanim {
  // gün → o gün alınan adet; null: ürünü anlaşılamayan, bu ürün olabilecek satış
  const gunler = new Map<string, number | null>()
  let tahmini = false, belirsiz = 0
  for (const s of l) {
    if (s.islem !== 'Sipariş') continue
    const g = gunu(s), kayitli = !!s.satirlar?.length
    const kalem = kayitli ? s.satirlar! : Number(s.borc) > 0 ? tahminEt(s.tarih, Number(s.borc)) : []
    // Arızalı değişim yeni alış değildir
    const adet = (kalem ?? []).reduce((t, u) => t + (uyar(u.ad) ? Number(u.adet) - Number(('arizali' in u && u.arizali) || 0) : 0), 0)
    if (adet > 0) { gunler.set(g, (gunler.get(g) ?? 0) + adet); if (!kayitli) tahmini = true }
    else if (!kalem && Number(s.borc) >= enAz) { belirsiz++; if (!gunler.has(g)) gunler.set(g, null) }
  }
  // Arasında ürünü anlaşılamayan satış olan iki alış ortalamaya katılmaz, süreyi olduğundan uzun gösterirdi
  let toplam = 0, ara = 0, onceki: string | null = null, adet = 0, alis = 0, ilk = '', son = ''
  for (const [g, n] of [...gunler].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (n == null) { onceki = null; continue }
    if (onceki) { toplam += (Date.parse(g) - Date.parse(onceki)) / 864e5; ara++ }
    onceki = g; adet += n; alis++; ilk ||= g; son = g
  }
  return { ad, gun: ara ? Math.max(1, Math.round(toplam / ara)) : null, belirsiz, alis, adet, ilk, son, tahmini }
}

// Yalnız müşterinin aldığı ürünler döner; hiçbiri bulunamazsa boş liste
export const ortalamaKullanim = (l: ESatir[]): Kullanim[] => TURLER.map((t) => hesapla(l, t)).filter((k) => k.alis > 0)

const trh = (g: string) => g.split('-').reverse().join('.')
export const kullanimYaz = (k: Kullanim) => (k.gun != null ? `${k.gun.toLocaleString('tr-TR')} gün` : k.alis < 2 ? 'tek alış' : 'hesaplanamadı')
export function kullanimAciklama(l: Kullanim[]) {
  const satir = l.map((k) => `${k.ad}: ${k.alis > 1 ? `${trh(k.ilk)} – ${trh(k.son)} arasında ${k.alis} ayrı günde` : `${trh(k.ilk)} tarihinde`} toplam ${k.adet.toLocaleString('tr-TR')} adet.`)
  if (!l.length) satir.push('Ürünü belli bir tüp ya da su alışı bulunamadı.')
  if (l.some((k) => k.tahmini)) satir.push('MAVA’dan gelen satışlarda ürün yazmadığı için tutardan tahmin edildi.')
  if (l.some((k) => k.belirsiz)) satir.push('Ürünü tutardan anlaşılamayan satışlar hesaba katılmadı.')
  return satir.join('\n')
}
