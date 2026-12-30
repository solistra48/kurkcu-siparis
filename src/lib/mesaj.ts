import { useCallback, useEffect, useRef, useState } from 'react'
import { sb, hataKaydet } from './supabase'
import { bip, bildirimGoster } from './bildirim'
import { PUSH_VAR } from './push'

// Merkezden plasiyere tek yönlü mesaj. Plasiyer cevap yazamaz, yalnız "Tamam" der.
export type Mesaj = { id: number; plasiyer_id: number; metin: string; zaman: string; goruldu: string | null }

function izle(ad: string, yukle: () => void, suzgec?: string) {
  yukle()
  const one = () => { if (document.visibilityState === 'visible') yukle() }
  const t = setInterval(one, 60_000)
  const k = sb.channel(ad).on('postgres_changes', { event: '*', schema: 'public', table: 'plasiyer_mesaj', ...(suzgec ? { filter: suzgec } : {}) }, yukle).subscribe()
  document.addEventListener('visibilitychange', one); addEventListener('online', one)
  return () => { clearInterval(t); void sb.removeChannel(k); document.removeEventListener('visibilitychange', one); removeEventListener('online', one) }
}

// Merkez: bugün gönderilenler
export function useGonderilenler() {
  const [liste, setListe] = useState<Mesaj[]>([])
  const yukle = useCallback(async () => {
    const bugun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
    const { data, error } = await sb.from('plasiyer_mesaj').select('id, plasiyer_id, metin, zaman, goruldu').gte('zaman', `${bugun}T00:00:00+03:00`).order('id', { ascending: false })
    if (error) hataKaydet(error); else setListe((data ?? []) as Mesaj[])
  }, [])
  useEffect(() => izle('mesaj-merkez', () => void yukle()), [yukle])
  return { liste, yukle }
}

// Telefon: "Tamam" denmemiş, son 24 saatin mesajları
export function useGelenMesajlar(plasiyer: number | null) {
  const [liste, setListe] = useState<Mesaj[]>([])
  const gorulen = useRef<Set<number> | null>(null), kapanan = useRef(new Set<number>())
  useEffect(() => {
    gorulen.current = null
    if (!plasiyer) { setListe([]); return }
    let bitti = false
    const birak = izle(`mesaj-${plasiyer}`, () => void (async () => {
      const { data, error } = await sb.from('plasiyer_mesaj').select('id, plasiyer_id, metin, zaman, goruldu').eq('plasiyer_id', plasiyer).is('goruldu', null).gte('zaman', new Date(Date.now() - 864e5).toISOString()).order('id')
      if (error || bitti) return // bağlantı yoksa eldeki mesaj ekranda kalır
      const l = ((data ?? []) as Mesaj[]).filter((m) => !kapanan.current.has(m.id))
      const yeni = gorulen.current ? l.filter((m) => !gorulen.current!.has(m.id)) : []
      gorulen.current = new Set([...(gorulen.current ?? []), ...l.map((m) => m.id)])
      setListe(l)
      if (yeni.length && !PUSH_VAR) { bip(); for (const m of yeni) void bildirimGoster('📢 Merkezden mesaj', m.metin, `mesaj-${m.id}`) } // uygulamada bildirimi Firebase getirir
    })(), `plasiyer_id=eq.${plasiyer}`)
    return () => { bitti = true; birak() }
  }, [plasiyer])
  const tamam = async (id: number) => {
    kapanan.current.add(id); setListe((l) => l.filter((m) => m.id !== id))
    const { error } = await sb.rpc('mesaj_goruldu', { p_id: id })
    if (error) { hataKaydet(error); kapanan.current.delete(id) } // yazılamadıysa bir sonraki yoklamada yeniden görünür
  }
  return { liste, tamam }
}
