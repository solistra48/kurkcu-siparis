import { gunu, type ESatir } from './ekstre'
import { tahminEt } from './cariYas'

// Ortalama kullanım süresi: müşteri ortalama kaç günde bir tüp alıyor (iki tüp alışı arasındaki günlerin ortalaması)
export type Kullanim = { gun: number | null; belirsiz: number; alis: number; adet: number; ilk: string; son: string; tahmini: boolean }
const tupMu = (ad: string) => /^\d+\s*KG .*TÜP$/.test(ad.trim().toLocaleUpperCase('tr-TR'))
const EN_AZ_TUP = 700 // ürünü yazmayan satışta bundan küçük tutar 12'lik tüp olamaz

export function ortalamaKullanim(l: ESatir[]): Kullanim {
  // gün → o gün alınan tüp; null: ürünü anlaşılamayan, tüp olabilecek satış
  const gunler = new Map<string, number | null>()
  let tahmini = false, belirsiz = 0
  for (const s of l) {
    if (s.islem !== 'Sipariş') continue
    const g = gunu(s), kayitli = !!s.satirlar?.length
    const kalem = kayitli ? s.satirlar! : Number(s.borc) > 0 ? tahminEt(s.tarih, Number(s.borc)) : []
    // Arızalı değişim yeni alış değildir
    const adet = (kalem ?? []).reduce((t, u) => t + (tupMu(u.ad) ? Number(u.adet) - Number(('arizali' in u && u.arizali) || 0) : 0), 0)
    if (adet > 0) { gunler.set(g, (gunler.get(g) ?? 0) + adet); if (!kayitli) tahmini = true }
    else if (!kalem && Number(s.borc) >= EN_AZ_TUP) { belirsiz++; if (!gunler.has(g)) gunler.set(g, null) }
  }
  // Arasında ürünü anlaşılamayan satış olan iki alış ortalamaya katılmaz, süreyi olduğundan uzun gösterirdi
  let toplam = 0, ara = 0, onceki: string | null = null, adet = 0, alis = 0, ilk = '', son = ''
  for (const [g, n] of [...gunler].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (n == null) { onceki = null; continue }
    if (onceki) { toplam += (Date.parse(g) - Date.parse(onceki)) / 864e5; ara++ }
    onceki = g; adet += n; alis++; ilk ||= g; son = g
  }
  return { gun: ara ? Math.max(1, Math.round(toplam / ara)) : null, belirsiz, alis, adet, ilk, son, tahmini }
}

const trh = (g: string) => g.split('-').reverse().join('.')
export const kullanimYaz = (k: Kullanim) => (k.gun != null ? `${k.gun.toLocaleString('tr-TR')} gün` : k.belirsiz ? 'hesaplanamadı' : 'yeterli tüp alışı yok')
export function kullanimAciklama(k: Kullanim) {
  const eksik = k.belirsiz ? ` MAVA’dan gelen ${k.belirsiz} satışta ürün yazmıyor ve tutardan anlaşılamıyor; bunlar hesaba katılmadı.` : ''
  if (k.gun == null) return `Hesap için en az iki ayrı günde tüp alışı gerekir.${eksik}`
  return `${trh(k.ilk)} – ${trh(k.son)} arasında ${k.alis} ayrı günde toplam ${k.adet.toLocaleString('tr-TR')} tüp aldı.${k.tahmini ? ' MAVA’dan gelen satışlarda tüp alışı tutardan tahmin edildi.' : ''}${eksik}`
}
