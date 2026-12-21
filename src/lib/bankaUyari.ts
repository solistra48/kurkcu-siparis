import { flushSync } from 'react-dom'

// Banka seçim kutularına yayılır: boşken turuncu durur, bankaUyar() onu bulup imleci oraya getirir
export const bankaBos = (pos: unknown) => (pos ? {} : { 'data-banka-bos': '' })
// Banka seçilmeden kaydedilmek istenince: uyarı penceresi çıkar, Tamam'dan sonra boş banka kutusu seçili olur
export function bankaUyar(once?: () => void) {
  if (once) flushSync(once)
  alert('BANKA SEÇİLMEDİ\n\nÖdemenin hangi bankaya yapıldığını seçin. Banka seçilmeden kaydedilmez.')
  const l = [...document.querySelectorAll<HTMLSelectElement>('select[data-banka-bos]')].filter((x) => x.offsetParent)
  ;(l.find((x) => x.closest('.pencere')) ?? l[0])?.focus() // açık pencere varsa önce onunki
}
