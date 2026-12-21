import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from './supabase'
import { adSoyad } from './format'

// WhatsApp'tan yazanlar (telefondaki uygulama gönderir). Son iki günün mesajları da gelir; kutu ancak listeden seçilince açılır.
export type Yazan = { id: number; numara: string | null; ad: string; zaman: string; acildi: string | null; gizli: boolean; musteri?: string; mesajlar?: { z: number; m: string }[] }
const GUN = 2
export const bekler = (y: Yazan) => !y.acildi || y.acildi < y.zaman

export function useWhatsapp() {
  const [liste, setListe] = useState<Yazan[]>([])
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('whatsapp_gelen').select('id, numara, ad, zaman, acildi, gizli, mesajlar')
      .or(`gizli.eq.true,zaman.gte.${new Date(Date.now() - GUN * 86400000).toISOString()}`).order('zaman', { ascending: false }).limit(200)
    if (error) { hataKaydet(error); return }
    const l = data as Yazan[]
    const nolar = l.flatMap((y) => (y.numara && !y.gizli ? [y.numara] : []))
    const adlar = new Map<string, string>()
    if (nolar.length) {
      const { data: m, error: h } = await sb.from('musteri_telefon').select('numara, musteri:musteri_id(ad, soyad, unvan)').in('numara', nolar)
      if (h) hataKaydet(h)
      else for (const t of m as unknown as { numara: string; musteri: Parameters<typeof adSoyad>[0] | null }[]) if (t.musteri && !adlar.has(t.numara)) adlar.set(t.numara, adSoyad(t.musteri))
    }
    setListe(l.map((y) => ({ ...y, musteri: y.numara ? adlar.get(y.numara) : undefined })))
  }, [])
  useEffect(() => {
    let t = 0
    const k = sb.channel(`whatsapp-${Math.random()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'whatsapp_gelen' }, () => { clearTimeout(t); t = window.setTimeout(() => void yukle(), 300) })
      .subscribe((d) => { if (d === 'SUBSCRIBED') void yukle() })
    const ilk = setTimeout(() => void yukle(), 0)
    return () => { clearTimeout(t); clearTimeout(ilk); sb.removeChannel(k) }
  }, [yukle])
  const degistir = useCallback((y: Yazan, v: Partial<Pick<Yazan, 'acildi' | 'gizli'>>) => {
    setListe((l) => l.map((x) => (x.id === y.id ? { ...x, ...v } : x)))
    sb.from('whatsapp_gelen').update(v).eq('id', y.id).then(({ error }) => { if (error) { hataKaydet(error); void yukle() } })
  }, [yukle])
  return { liste, degistir }
}
