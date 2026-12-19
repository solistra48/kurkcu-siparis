import { useCallback, useEffect, useState } from 'react'
import { sb } from './supabase'

export type Mola = { id: number; plasiyer_id: number; basladi: string; bitis: string; bitti: string | null }
export const molada = (m: Mola | undefined) => !!m && !m.bitti && new Date(m.bitis).getTime() > Date.now()

export const bugunTR = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
// Molanın süresi (saniye); sürüyorsa şimdiye kadar
export const molaSn = (m: Pick<Mola, 'basladi' | 'bitis' | 'bitti'>) => Math.max(0, (Math.min(new Date(m.bitti ?? m.bitis).getTime(), Date.now()) - new Date(m.basladi).getTime()) / 1000)
// Günde toplam 1 saat: kalan dakika
export const kalanDk = (l: Mola[]) => Math.max(0, Math.floor((3600 - l.reduce((t, m) => t + molaSn(m), 0)) / 60))

// Süren yemek molaları; başlayınca, bitince ve dakikada bir yenilenir
export function useMolalar() {
  const [liste, setListe] = useState<Mola[] | null>(null)
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('yemek_molasi').select('id, plasiyer_id, basladi, bitis, bitti').is('bitti', null).gt('bitis', new Date().toISOString())
    if (!error) setListe((data ?? []) as Mola[])
  }, [])
  useEffect(() => {
    void yukle()
    const t = setInterval(yukle, 60_000)
    const k = sb.channel(`mola-${Math.random()}`).on('postgres_changes', { event: '*', schema: 'public', table: 'yemek_molasi' }, () => void yukle()).subscribe()
    return () => { clearInterval(t); sb.removeChannel(k) }
  }, [yukle])
  return { liste, yukle }
}
