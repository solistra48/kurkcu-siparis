import { useEffect, useRef } from 'react'

// Sayfa kısayolları (F tuşları). Alt+F4 gibi birleşimlere ve basılı tutmaya karışmaz; yalnız ilgili sayfa açıkken dinler.
export function useTuslar(acik: boolean, tuslar: Record<string, (e: KeyboardEvent) => void>) {
  const son = useRef(tuslar)
  son.current = tuslar
  useEffect(() => {
    if (!acik) return
    const t = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !son.current[e.key]) return
      if (/^F\d/.test(e.key)) e.preventDefault() // Firefox'un kendi F tuşu işleri (menü, imleçle gezme) açılmasın
      if (!e.repeat || e.key.startsWith('Arrow')) son.current[e.key](e)
    }
    addEventListener('keydown', t); return () => removeEventListener('keydown', t)
  }, [acik])
}
export const pencereVar = () => !!document.querySelector('.pencere-arka')
// Yarım yazılan kutu (örn. birim fiyat) önce işlensin, komut ondan sonra çalışsın
export const yaziyiBitir = (sonra: () => void) => { (document.activeElement as HTMLElement | null)?.blur(); setTimeout(sonra, 30) }
// Kapsayıcıya konur: Enter bir sonraki yazı kutusuna geçirir
export const enterleIlerle = (e: React.KeyboardEvent<HTMLElement>) => {
  if (e.key !== 'Enter' || e.defaultPrevented || !(e.target instanceof HTMLInputElement)) return
  const l = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input:not([disabled]):not([type=checkbox])')], y = l[l.indexOf(e.target) + 1]
  if (y) { e.preventDefault(); y.focus(); y.select() }
}
