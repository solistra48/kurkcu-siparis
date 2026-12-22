import { tl } from './format'

// Teslimde alınan para siparişten farklıysa ne olacağı. Telefon ve bilgisayar aynı kuralı kullanır (sunucu da eksik ödemeyi reddeder).
// bakiye: müşterinin bu sipariş dahil, ödeme düşülmeden önceki borcu
// sinir: plasiyerin alabileceği en fazla tutar (borcu + bu sipariş); yalnız plasiyerde gelir, müşteri alacaklı duruma düşmesin diye
export function odemeDurumu(tutar: number, alinan: number, cariVerilir: boolean, musteri: string, bakiye: number | null, sinir: number | null = null) {
  const kurus = (n: number) => Math.round(n * 100) / 100
  const fark = kurus(tutar - alinan)
  if (sinir != null && kurus(alinan - Math.max(sinir, 0)) > 0) return {
    engel: sinir <= 0 ? `${musteri} müşterisinin borcu yok, siparişten fazla para alınamaz. Müşteri alacaklı duruma düşemez.`
      : `En fazla ${tl(sinir)} alınabilir (borcu + bu sipariş). Müşteri alacaklı duruma düşemez.`, uyari: '',
  }
  // Müşterinin alacağı varsa siparişin o kadarı zaten ödenmiş sayılır
  const gerekli = sinir == null ? tutar : Math.min(tutar, Math.max(sinir, 0))
  const eksik = kurus(gerekli - alinan)
  if (eksik > 0 && !cariVerilir) return { engel: `Eksik ödeme: ${tl(eksik)}. ${musteri} müşterisine cari verilmez, tamamı alınmadan teslim edilemez.`, uyari: '' }
  if (fark > 0 && eksik <= 0) return { engel: '', uyari: `${tl(fark)} müşterinin alacağından düşülecek.` }
  if (fark > 0) return { engel: '', uyari: `${tl(fark)} eksik alındı. ${musteri} müşterisine borç yazılacak.` }
  if (fark < 0) {
    const son = bakiye == null ? null : kurus(bakiye - alinan)
    const sonuc = son == null ? 'Fazlası müşterinin hesabına alacak yazılacak.'
      : son < 0 ? `Müşteri ${tl(-son)} ALACAKLI duruma geçecek.`
      : `Fazlası eski borcundan düşecek, ${son > 0 ? `${tl(son)} borcu kalacak` : 'borcu kapanacak'}.`
    return { engel: '', uyari: `${tl(-fark)} FAZLA ödeme alındı. ${sonuc}` }
  }
  return { engel: '', uyari: '' }
}
