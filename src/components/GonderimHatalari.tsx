import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { saat, tarih, buyuk } from '../lib/format'

type G = { no: string; ozet: string | null; hata: string; geldi: string; plasiyer: { ad: string } | null }
// Plasiyerin internetsizken girip sonradan yazılamayan kaydı (örn. sipariş bu arada iptal edilmiş) burada kalır, merkez elle halleder
export default function GonderimHatalari() {
  const [l, setL] = useState<G[]>([])
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('gonderim').select('no, ozet, hata, geldi, plasiyer(ad)').not('hata', 'is', null).is('goruldu', null).order('geldi')
    if (error) hataKaydet(error); else setL((data ?? []) as unknown as G[])
  }, [])
  useEffect(() => { void yukle(); const t = setInterval(() => { if (!document.hidden) void yukle() }, 60000); return () => clearInterval(t) }, [yukle])
  if (!l.length) return null
  return (
    <aside className="kart soz-kutu" aria-label="Kaydedilemeyen plasiyer kayıtları" style={{ border: '2px solid var(--kirmizi)' }}>
      <h2 style={{ fontSize: 18, color: 'var(--kirmizi)' }}>Plasiyerden Gelip Kaydedilemeyen ({l.length})</h2>
      {l.map((x) => <div key={x.no} style={{ border: '1px solid var(--kirmizi)', background: 'var(--kirmizi-acik)', borderRadius: 8, padding: '8px 10px' }}>
        <b>{buyuk(x.plasiyer?.ad)}</b> <span className="soluk">{tarih(x.geldi)} {saat(x.geldi)}</span><div>{x.ozet}</div><div style={{ color: 'var(--kirmizi)', fontWeight: 600 }}>{x.hata}</div>
        <button className="dugme" style={{ padding: '4px 10px', marginTop: 4 }} onClick={async () => { const { error } = await sb.from('gonderim').update({ goruldu: new Date().toISOString() }).eq('no', x.no); if (error) hataKaydet(error); void yukle() }}>Hallettim</button>
      </div>)}
    </aside>
  )
}
