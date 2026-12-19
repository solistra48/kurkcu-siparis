import { useEffect, useState } from 'react'
import { sb, hataKaydet } from './supabase'
import { hataMetni } from './format'
import { oku, yaz } from './depoKuyruk'

// Plasiyerin teslim, tahsilat, masraf ve arıza kayıtları önce telefona yazılır, sonra gönderilir.
// Bağlantı yoksa bekler, gelince kendiliğinden gider. Numarası aynı olan kayıt sunucuda ikinci kez yazılmaz.
export type Is = { no: string; tur: 'teslim' | 'ariza' | 'tahsilat' | 'masraf'; p: Record<string, unknown>; ozet: string; yapildi: number }
type Red = { no: string; ozet: string; hata: string }
let uid = ''
sb.auth.onAuthStateChange((_, s) => { const y = s?.user.id ?? uid; if (y !== uid) { uid = y; haber() } })
const haber = () => dispatchEvent(new Event('is-kuyruk'))
const isler = () => (uid ? oku<Is[]>(`isKuyruk:${uid}`) ?? [] : [])
const redler = () => (uid ? oku<Red[]>(`isRed:${uid}`) ?? [] : [])
const islerYaz = (f: (l: Is[]) => Is[]) => { yaz(`isKuyruk:${uid}`, f(isler())); haber() }
export const redSil = (no: string) => { yaz(`isRed:${uid}`, redler().filter((x) => x.no !== no)); haber() }
const yeniNo = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16))

const baglantiHatasi = (e: { code?: unknown }) => !e.code || String(e.code) === '20' || /^(PGRST[03]|08|40|53|55|57)/.test(String(e.code))
const ucusta = new Set<string>() // şu an gönderilmekte olanlar
async function yolla(x: Is, bekledi: boolean): Promise<{ durum: 'tamam' | 'red' | 'hata' | 'baglanti'; hata: string }> {
  if (!navigator.onLine) return { durum: 'baglanti', hata: '' }
  const sure = new Promise<null>((r) => setTimeout(() => r(null), bekledi ? 20_000 : 10_000))
  const r = await Promise.race([sure, sb.rpc('gonderim_yaz', { p_no: x.no, p_tur: x.tur, p: x.p, p_ozet: x.ozet, p_bekledi: bekledi, p_gecikme: Math.max(0, (Date.now() - x.yapildi) / 1000) }).then((s) => s, (e: unknown) => ({ data: null, error: e as { code?: string } }))])
  if (!r) return { durum: 'baglanti', hata: '' }
  if (r.error) { if (baglantiHatasi(r.error)) return { durum: 'baglanti', hata: '' }; hataKaydet(r.error); return { durum: 'hata', hata: hataMetni(r.error) } }
  const hata = (r.data as { hata: string | null } | null)?.hata
  return hata ? { durum: 'red', hata } : { durum: 'tamam', hata: '' }
}

// 'bekliyor': telefonda duruyor, internet gelince gidecek. 'hata': kaydedilmedi, ekranda düzeltilip yeniden basılır.
export async function gonder(tur: Is['tur'], p: Is['p'], ozet: string): Promise<{ durum: 'tamam' | 'bekliyor' | 'hata'; hata: string }> {
  const x: Is = { no: yeniNo(), tur, p, ozet, yapildi: Date.now() }
  if (!uid) uid = (await sb.auth.getSession()).data.session?.user.id ?? ''
  ucusta.add(x.no)
  try {
    if (uid) islerYaz((l) => [...l, x]) // uygulama tam bu sırada kapansa da kayıt kaybolmaz
    const s = await yolla(x, false), sakli = isler().some((y) => y.no === x.no)
    if (s.durum === 'baglanti') return sakli ? { durum: 'bekliyor', hata: '' } : { durum: 'hata', hata: 'İnternet yok ve telefonda yer kalmadığı için kayıt saklanamadı.' }
    islerYaz((l) => l.filter((y) => y.no !== x.no))
    return s.durum === 'tamam' ? { durum: 'tamam', hata: '' } : { durum: 'hata', hata: s.hata }
  } finally { ucusta.delete(x.no); haber() }
}

let calisiyor = false
export async function isleriGonder() {
  if (calisiyor || !uid) return
  calisiyor = true
  try {
    for (const x of isler().filter((y) => !ucusta.has(y.no))) {
      const s = await yolla(x, true)
      if (s.durum === 'baglanti') return
      if (s.durum === 'hata') continue // kuyrukta kalır, yeniden denenir
      if (s.durum === 'red') yaz(`isRed:${uid}`, [...redler(), { no: x.no, ozet: x.ozet, hata: s.hata }].slice(-20))
      islerYaz((l) => l.filter((y) => y.no !== x.no))
      dispatchEvent(new Event('is-gitti'))
    }
  } finally { calisiyor = false }
}

// Bekleyenler: ekranda gönderilmekte olan değil, gerçekten bağlantı bekleyen kayıtlar
export function useIsler() {
  const [d, setD] = useState(() => ({ isler: isler().filter((x) => !ucusta.has(x.no)), redler: redler() }))
  useEffect(() => {
    const f = () => setD({ isler: isler().filter((x) => !ucusta.has(x.no)), redler: redler() })
    f(); addEventListener('is-kuyruk', f); return () => removeEventListener('is-kuyruk', f)
  }, [])
  return d
}

// Son görülen liste telefonda kalır; internet yokken onun üstünden çalışılır
export const sonHali = <T,>(k: string) => oku<T>(`sonHal:${k}`)
export const sonHaliYaz = (k: string, v: unknown) => yaz(`sonHal:${k}`, v)
