import { useLayoutEffect, useRef } from 'react'

// Az satır olsa da toplam satırı listenin en altında dursun diye araya boşluk konur. kay: kayan kutu, bosluk: tablonun son tbody'si (tek satır)
export function useAltSabit(degisen: unknown) {
  const kay = useRef<HTMLDivElement>(null), bosluk = useRef<HTMLTableSectionElement>(null)
  useLayoutEffect(() => {
    const k = kay.current, b = bosluk.current
    if (!k || !b) return
    const ayarla = () => { b.style.display = 'none'; const h = k.clientHeight - k.firstElementChild!.getBoundingClientRect().height; b.style.display = h > 1 ? '' : 'none'; (b.firstElementChild as HTMLElement).style.height = `${Math.floor(h)}px` }
    ayarla()
    const o = new ResizeObserver(ayarla); o.observe(k)
    return () => o.disconnect()
  }, [degisen])
  return { kay, bosluk }
}
