// Excel'deki kısa sütun adları
export function kisaAd(ad: string) {
  const a = ad.toLocaleUpperCase('tr-TR')
  if (a.includes('DAMACANA')) return 'DAM'
  if (a.includes('MARİN')) return '2 Marin'
  if (a.startsWith('2 KG')) return '2'
  if (a.includes('UZUN')) return 'Uzun'
  if (a.includes('İZOMAX')) return '12 İZO'
  if (a.includes('ŞİŞMAN')) return 'Şiş.'
  if (a.includes('PROMAX')) return '24 PRO'
  if (a.startsWith('24 KG')) return '24'
  if (a.includes('PROPAN')) return 'PR'
  if (a.startsWith('45 KG')) return '45'
  return ad
}
// Boşlar tüp boyuna göre toplanır (12'lik boş uzun/şişman/izomax için ortaktır)
export function boy(ad: string) {
  const a = ad.toLocaleUpperCase('tr-TR')
  if (a.includes('DAMACANA')) return 'DAM'
  const m = a.match(/^(\d+)\s*KG/)
  return m ? m[1] : 'Diğer'
}
const SIRA = ['2', '2 Marin', 'Uzun', '12 İZO', 'Şiş.', '24', '24 PRO', '45', 'PR', 'DAM']
// Depo uygulamasındaki ürün sırası; sonra diğer ürünler, en altta marin tüp
export const tupSira = (ad: string) => { const k = kisaAd(ad), i = SIRA.indexOf(k); return k === '2 Marin' ? 999 : i < 0 ? 99 : i }
// 12'lik uzun ve şişmanın boşu tek kalemdir (veritabanında şişmanın satırında durur)
export const ORTAK_BOS = '12 KG BOŞ'
