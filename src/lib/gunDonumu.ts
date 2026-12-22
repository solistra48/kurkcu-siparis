import { useEffect, useRef } from 'react'
import { bugunIst } from './depoKuyruk'
import { pencereVar } from './tus'

// Geceden açık kalan sayfada tarih "bugün"deyse yeni güne geçer. Sayfa yeniden yüklenmez.
// İş yapılırken değişmesin: bilgisayara 30 dakika dokunulmamış olmalı, açık pencere olmamalı (gece yarısını geçen akşam hesabı gibi).
// Elle seçilen eski tarih değişmez.
const BOS = 30 * 60e3
const HAREKET = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const

export function useGunDonumu(secili: string[], gec: (bugun: string) => void, enErken = 0) {
  const son = useRef({ secili, gec }); son.current = { secili, gec }
  useEffect(() => {
    let gun = bugunIst(), hareket = Date.now()
    const bak = () => {
      const b = bugunIst()
      if (b === gun || Date.now() - hareket < BOS || pencereVar()) return
      if (new Date(Date.now() + 3 * 3600e3).getUTCHours() < enErken) return
      const eski = gun; gun = b
      if (son.current.secili.every((x) => x === eski)) son.current.gec(b)
    }
    // Uykudan uyanan bilgisayarda ilk harekette, daha tıklanmadan geçer
    const kipirdadi = () => { bak(); hareket = Date.now() }
    const t = setInterval(bak, 30_000)
    for (const o of HAREKET) addEventListener(o, kipirdadi, { capture: true, passive: true })
    return () => { clearInterval(t); for (const o of HAREKET) removeEventListener(o, kipirdadi, { capture: true }) }
  }, [enErken])
}
