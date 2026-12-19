import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { tupSira } from '../pages/SayimOzeti'
import './depoRapor.css'

// Eski "Depo Yönetim" uygulamasının izleme ekranı: günün raporları depo depo
type Depo = { id: number; ad: string; tur: string }
type Gonderim = { depo_id: number; zaman: string; gonderen: string | null; islem_notu: string | null }
type Satir = { depo_id: number; urun_id: number; dolu: number; bos: number; dolu_sayildi: boolean; bos_sayildi: boolean; urun: { ad: string } | null }
type Durum = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number }

export default function DepoIzleme({ gun, depolar, ac }: { gun: string; depolar: Depo[]; ac: (id: number) => void }) {
  const [v, setV] = useState<{ g: Gonderim[]; s: Satir[]; d: Durum[]; ofis: Set<string>; kisi: { ad: string; depo_id: number | null }[] } | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => {
    setBekle(true)
    const [g, s, d, p, k] = await Promise.all([
      sb.from('depo_sayim_gonderim').select('depo_id, zaman, gonderen, islem_notu').eq('gun', gun),
      sb.from('depo_sayim').select('depo_id, urun_id, dolu, bos, dolu_sayildi, bos_sayildi, urun(ad)').eq('gun', gun),
      sb.rpc('depo_durum', { p_gun: gun }),
      sb.from('personel').select('user_id, rol'),
      sb.from('plasiyer').select('ad, depo_id').eq('aktif', true).order('id'),
    ])
    setBekle(false)
    const e = g.error ?? s.error ?? d.error ?? p.error ?? k.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setHata('')
    setV({
      g: g.data as Gonderim[], s: s.data as unknown as Satir[], d: (d.data ?? []) as Durum[], kisi: k.data ?? [],
      ofis: new Set((p.data ?? []).filter((x) => x.rol !== 'plasiyer').map((x) => x.user_id as string)),
    })
  }, [gun])
  useEffect(() => { void yukle() }, [yukle])

  if (!v) return <p className="soluk">{hata || 'Yükleniyor…'}</p>
  const gon = (id: number) => v.g.find((x) => x.depo_id === id)
  const liste = depolar.filter((d) => d.tur === 'ana' || v.kisi.some((k) => k.depo_id === d.id) || gon(d.id)).sort((a, b) => Number(b.tur === 'ana') - Number(a.tur === 'ana') || a.id - b.id)
  return (
    <div className="ds dy">
      <div className="dy-ozet"><b>{liste.filter((d) => gon(d.id)).length} / {liste.length} depo gönderildi · {tarih(gun)}</b><button type="button" className="sessiz" disabled={bekle} onClick={() => void yukle()}>↻ Yenile</button></div>
      {hata && <div className="ds-durum hata">{hata}</div>}
      <div className="dy-kartlar">
        {liste.map((d) => {
          const g = gon(d.id), kisiler = v.kisi.filter((k) => k.depo_id === d.id).map((k) => k.ad).join(', ')
          const satir = v.s.filter((x) => x.depo_id === d.id).sort((a, b) => tupSira(a.urun?.ad ?? '') - tupSira(b.urun?.ad ?? '') || a.urun_id - b.urun_id)
          // Fark, depo daha önce sayılmışsa anlamlı
          const fark = (x: Satir, a: 'dolu' | 'bos') => {
            const b = v.d.find((y) => y.depo_id === d.id && y.urun_id === x.urun_id), f = b?.devir_gun ? x[a] - b[`beklenen_${a}`] : 0
            return f !== 0 && <small className={f < 0 ? 'eksik' : 'fazla'}>{f > 0 ? '+' : ''}{f}</small>
          }
          return (
            <section key={d.id} className={`ds-kart${g ? '' : ' yok'}`}>
              <div className="dy-bas"><h2>{d.ad}</h2>{g ? <span className="saat">{saat(g.zaman)}</span> : <span className="yok">Gönderilmedi</span>}</div>
              <div className="dy-alt"><span>{kisiler || d.ad}</span>{g?.gonderen && v.ofis.has(g.gonderen) && <em>yönetici girdi</em>}<button type="button" className="sessiz" onClick={() => ac(d.id)}>{g ? 'Düzelt' : 'Sayım gir'}</button></div>
              {g && <table>
                <thead><tr><th>Ürün</th><th>Dolu</th><th>Boş</th></tr></thead>
                <tbody>{satir.map((x) => (
                  <tr key={x.urun_id}><td>{x.urun?.ad}</td><td>{x.dolu_sayildi ? <>{x.dolu}{fark(x, 'dolu')}</> : '—'}</td><td>{x.bos_sayildi ? <>{x.bos}{fark(x, 'bos')}</> : '—'}</td></tr>
                ))}</tbody>
              </table>}
              {g?.islem_notu && <p className="dy-not">Not: {g.islem_notu}</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
