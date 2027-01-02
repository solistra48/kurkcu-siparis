import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, sureYaz } from '../lib/format'
import { siparisIzle } from '../lib/canli'

type Satir = { plasiyer_id: number; plasiyer: string; bekleyen: number; teslim: number; ort_dk: number | null; sure_sayisi: number }
const sure = (dk: number | null) => (dk == null ? '–' : sureYaz(dk))

// Bugünün özeti: her plasiyerin bekleyeni, teslim ettiği ve ortalama teslimat süresi. Kendi satırı en üstte durur.
export default function GununTablosu({ plasiyer }: { plasiyer: number | null }) {
  const [liste, setListe] = useState<Satir[] | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const { data, error } = await sb.rpc('gunun_tablosu')
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setListe((data ?? []) as Satir[])
  }, [])
  useEffect(() => {
    void yukle()
    const birak = siparisIzle({ yenile: () => void yukle() })
    // Başka plasiyerin siparişi bu telefona canlı gelmeyebilir; ekran açıkken dakikada bir de sorulur
    const t = setInterval(() => { if (document.visibilityState === 'visible') void yukle() }, 60000)
    addEventListener('is-gitti', yukle)
    return () => { birak(); clearInterval(t); removeEventListener('is-gitti', yukle) }
  }, [yukle])

  const l = [...(liste ?? [])].sort((a, b) => Number(b.plasiyer_id === plasiyer) - Number(a.plasiyer_id === plasiyer))
  const topla = (f: (x: Satir) => number) => l.reduce((t, x) => t + f(x), 0)
  const n = topla((x) => x.sure_sayisi)
  const ort = n ? Math.round(topla((x) => (x.ort_dk ?? 0) * x.sure_sayisi) / n) : null
  return (
    <>
      {hata && <div className="m-uyari kirmizi">{hata}</div>}
      {!liste && !hata && <p className="m-bos">Hazırlanıyor…</p>}
      {liste && (
        <table className="m-gtablo">
          <thead><tr><th>Plasiyer</th><th>Bekleyen</th><th>Teslim</th><th>Ort. süre</th></tr></thead>
          <tbody>
            {l.map((x) => (
              <tr key={x.plasiyer_id} className={x.plasiyer_id === plasiyer ? 'ben' : undefined}>
                <td>{x.plasiyer}</td><td>{x.bekleyen}</td><td>{x.teslim}</td><td>{sure(x.ort_dk)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Toplam</td><td>{topla((x) => x.bekleyen)}</td><td>{topla((x) => x.teslim)}</td><td>{sure(ort)}</td></tr></tfoot>
        </table>
      )}
    </>
  )
}
