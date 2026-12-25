import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from './supabase'
import { adSoyad } from './format'

// Üst menüdeki "Aramalar" listesi: telefon çalınca arama tablosuna düşen numaralar burada toplanır.
// WhatsApp listesinin eşi; son 24 saat gösterilir, görülmeyenler rozette sayılır.
export type Gelen = { id: number; numara: string; kaynak: string | null; zaman: string; musteri?: string; soyad?: string }
const GUN = 1
const GORULDU = 'aramaGoruldu' // bu tarayıcıda bakılmış arama id'leri (en yeni 500)

// +90 532…, 532… → 0532… (müşteri telefonları böyle kayıtlı)
export const duzNo = (n: string) => { const d = String(n || '').replace(/\D/g, ''); return d.length >= 10 ? `0${d.slice(-10)}` : d }

const gorulduOku = (): Set<number> => { try { return new Set(JSON.parse(localStorage.getItem(GORULDU) ?? '[]') as number[]) } catch { return new Set() } }
const gorulduYaz = (s: Set<number>) => { try { localStorage.setItem(GORULDU, JSON.stringify([...s].slice(-500))) } catch { /* saklanamazsa önemli değil */ } }

export function useAramalar() {
  const [liste, setListe] = useState<Gelen[]>([])
  const [goruldu, setGoruldu] = useState<Set<number>>(gorulduOku)

  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('arama').select('id, numara, kaynak, zaman')
      .gte('zaman', new Date(Date.now() - GUN * 86400000).toISOString()).order('id', { ascending: false }).limit(200)
    if (error) { hataKaydet(error); return }
    const l = data as Gelen[]
    const nolar = [...new Set(l.map((x) => duzNo(x.numara)).filter((n) => n.length >= 10))]
    const adlar = new Map<string, { ad: string; soyad: string }>()
    if (nolar.length) {
      const { data: m, error: h } = await sb.from('musteri_telefon').select('numara, musteri:musteri_id(ad, soyad, unvan)').in('numara', nolar)
      if (h) hataKaydet(h)
      else for (const t of m as unknown as { numara: string; musteri: Parameters<typeof adSoyad>[0] & { soyad?: string | null } | null }[]) if (t.musteri && !adlar.has(t.numara)) adlar.set(t.numara, { ad: adSoyad(t.musteri), soyad: t.musteri.soyad ?? '' })
    }
    setListe(l.map((x) => { const k = adlar.get(duzNo(x.numara)); return { ...x, musteri: k?.ad, soyad: k?.soyad } }))
  }, [])

  useEffect(() => {
    let t = 0
    const k = sb.channel(`aramalar-${Math.random()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arama' }, () => { clearTimeout(t); t = window.setTimeout(() => void yukle(), 300) })
      .subscribe((d) => { if (d === 'SUBSCRIBED') void yukle() })
    const ilk = setTimeout(() => void yukle(), 0)
    return () => { clearTimeout(t); clearTimeout(ilk); sb.removeChannel(k) }
  }, [yukle])

  const gor = useCallback((id: number) => setGoruldu((s) => { if (s.has(id)) return s; const y = new Set(s).add(id); gorulduYaz(y); return y }), [])
  const hepsiGor = useCallback(() => setGoruldu((s) => { const y = new Set(s); for (const x of liste) y.add(x.id); gorulduYaz(y); return y }), [liste])
  return { liste, goruldu, gor, hepsiGor }
}
