import { tl } from './format'

// Teslimde alınan para siparişten farklıysa ne olacağı. Telefon ve bilgisayar aynı kuralı kullanır (sunucu da eksik ödemeyi reddeder).
// bakiye: müşterinin bu sipariş dahil, ödeme düşülmeden önceki borcu
export function odemeDurumu(tutar: number, alinan: number, cariVerilir: boolean, musteri: string, bakiye: number | null) {
  const fark = Math.round((tutar - alinan) * 100) / 100
  if (fark > 0 && !cariVerilir) return { engel: `Eksik ödeme: ${tl(fark)}. ${musteri} müşterisine cari verilmez, tamamı alınmadan teslim edilemez.`, uyari: '' }
  if (fark > 0) return { engel: '', uyari: `${tl(fark)} eksik alındı. ${musteri} müşterisine borç yazılacak.` }
  if (fark < 0) {
    const son = bakiye == null ? null : Math.round((bakiye - alinan) * 100) / 100
    const sonuc = son == null ? 'Fazlası müşterinin hesabına alacak yazılacak.'
      : son < 0 ? `Müşteri ${tl(-son)} ALACAKLI duruma geçecek.`
      : `Fazlası eski borcundan düşecek, ${son > 0 ? `${tl(son)} borcu kalacak` : 'borcu kapanacak'}.`
    return { engel: '', uyari: `${tl(-fark)} FAZLA ödeme alındı. ${sonuc}` }
  }
  return { engel: '', uyari: '' }
}
