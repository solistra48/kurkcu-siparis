import { useSyncExternalStore } from 'react'
import { oku, yaz } from './depoKuyruk'

// Konum penceresi açık bırakılırsa sonraki müşterilerde ve bilgisayar yeniden açılınca da açık gelir
let acik = oku<boolean>('konumAcik') ?? false
const dinleyen = new Set<() => void>()
export const konumAcikYap = (v: boolean) => { acik = v; yaz('konumAcik', v); dinleyen.forEach((f) => f()) }
export const useKonumAcik = () => useSyncExternalStore((f) => { dinleyen.add(f); return () => dinleyen.delete(f) }, () => acik)

// Pencerenin yeri ve boyu ekranın dışına taşmaz
export type Cerceve = { x: number; y: number; w: number; h: number }
export const EN_AZ = { w: 280, h: 220 }
const arasi = (v: number, a: number, b: number) => Math.max(a, Math.min(v, b))
export const sigdir = (c: Cerceve, gen: number, yuk: number): Cerceve => {
  const w = arasi(c.w, EN_AZ.w, Math.max(EN_AZ.w, gen)), h = arasi(c.h, EN_AZ.h, Math.max(EN_AZ.h, yuk))
  return { w, h, x: arasi(c.x, 0, Math.max(0, gen - w)), y: arasi(c.y, 0, Math.max(0, yuk - h)) }
}
// yon: 'tasi' ya da tutulan kenarlar (n üst, s alt, w sol, e sağ); karşı kenar yerinde kalır
export const surukle = (b: Cerceve, yon: string, dx: number, dy: number, gen: number, yuk: number): Cerceve => {
  if (yon === 'tasi') return sigdir({ ...b, x: b.x + dx, y: b.y + dy }, gen, yuk)
  const c = { ...b }
  if (yon.includes('e')) c.w = arasi(b.w + dx, EN_AZ.w, gen - b.x)
  if (yon.includes('s')) c.h = arasi(b.h + dy, EN_AZ.h, yuk - b.y)
  if (yon.includes('w')) { c.x = arasi(b.x + dx, 0, b.x + b.w - EN_AZ.w); c.w = b.x + b.w - c.x }
  if (yon.includes('n')) { c.y = arasi(b.y + dy, 0, b.y + b.h - EN_AZ.h); c.h = b.y + b.h - c.y }
  return c
}
