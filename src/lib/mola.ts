import { useCallback, useEffect, useState } from 'react'
import { sb } from './supabase'

export type Mola = { id: number; plasiyer_id: number; basladi: string; bitis: string; bitti: string | null }
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
export const molada = (m: Mola | undefined) => !!m && !m.bitti && new Date(m.bitis).getTime() > Date.now()

// Bugünkü yemek molaları; başlayınca, bitince ve dakikada bir yenilenir
export function useMolalar() {
  const [liste, setListe] = useState<Mola[] | null>(null)
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('yemek_molasi').select('id, plasiyer_id, basladi, bitis, bitti').eq('gun', bugun())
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
