import { useState } from 'react'
import { oku, sil, yaz } from './depoKuyruk'

// Yazıldıkça bu bilgisayarda saklanan form değeri; anahtar (gün) değişince o günün taslağı gelir. sifirla: taslağı atar
export function useTaslak<T>(ad: string, bas: T): [T, (v: T) => void, () => void] {
  const k = `ofisTaslak:${ad}`
  const [s, setS] = useState(() => ({ k, v: oku<T>(k) ?? bas }))
  const v = s.k === k ? s.v : oku<T>(k) ?? bas
  if (s.k !== k) setS({ k, v })
  return [v, (y) => { setS({ k, v: y }); yaz(k, y) }, () => { setS({ k, v: bas }); sil(k) }]
}
