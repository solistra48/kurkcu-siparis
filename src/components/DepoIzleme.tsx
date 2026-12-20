import { MERKEZ_DEPO } from '../lib/merkez'
import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { tupSira } from '../lib/tup'
import './depoRapor.css'

// Eski "Depo Yönetim" uygulamasının izleme ekranı: günün raporları depo depo
type Depo = { id: number; ad: string; tur: string; ana_depo?: boolean }
type Gonderim = { depo_id: number; zaman: string; gonderen: string | null; islem_notu: string | null }
type Satir = { depo_id: number; urun_id: number; dolu: number; bos: number; dolu_sayildi: boolean; bos_sayildi: boolean; urun: { ad: string } | null }

export default function DepoIzleme({ gun, depolar, ac }: { gun: string; depolar: Depo[]; ac: (id: number) => void }) {
  const [v, setV] = useState<{ g: Gonderim[]; s: Satir[]; ofis: Set<string>; kisi: { ad: string; depo_id: number | null }[] } | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => {
    setBekle(true)
    const [g, s, p, k] = await Promise.all([
      sb.from('depo_sayim_gonderim').select('depo_id, zaman, gonderen, islem_notu').eq('gun', gun),
      sb.from('depo_sayim').select('depo_id, urun_id, dolu, bos, dolu_sayildi, bos_sayildi, urun(ad)').eq('gun', gun),
      sb.from('personel').select('user_id, rol'),
      sb.from('plasiyer').select('ad, depo_id').eq('aktif', true).order('id'),
    ])
    setBekle(false)
    const e = g.error ?? s.error ?? p.error ?? k.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setHata('')
    setV({
      g: g.data as Gonderim[], s: s.data as unknown as Satir[], kisi: k.data ?? [],
      ofis: new Set((p.data ?? []).filter((x) => x.rol !== 'plasiyer').map((x) => x.user_id as string)),
    })
  }, [gun])
  useEffect(() => { void yukle() }, [yukle])

  if (!v) return <p className="soluk">{hata || 'Yükleniyor…'}</p>
  const gon = (id: number) => v.g.find((x) => x.depo_id === id)
  // Ana depodaki araçlar Günlük Kasa → Ana Depo Kontrol'de
  const liste = depolar.filter((d) => !d.ana_depo || d.tur === 'ana').filter((d) => d.tur === 'ana' || v.kisi.some((k) => k.depo_id === d.id) || gon(d.id)).sort((a, b) => Number(b.tur === 'ana') - Number(a.tur === 'ana') || a.id - b.id)
  return (
    <div className="ds dy">
      <div className="dy-ozet"><b>{liste.filter((d) => gon(d.id)).length} / {liste.length} depo gönderildi · {tarih(gun)}</b><button type="button" className="sessiz" disabled={bekle} onClick={() => void yukle()}>↻ Yenile</button></div>
      {hata && <div className="ds-durum hata">{hata}</div>}
      <div className="dy-kartlar">
        {liste.map((d) => {
          const g = gon(d.id), kisiler = v.kisi.filter((k) => k.depo_id === d.id && d.id !== MERKEZ_DEPO).map((k) => k.ad).join(', ')
          const satir = v.s.filter((x) => x.depo_id === d.id).sort((a, b) => tupSira(a.urun?.ad ?? '') - tupSira(b.urun?.ad ?? '') || a.urun_id - b.urun_id)
          return (
            <section key={d.id} className={`ds-kart${g ? '' : ' yok'}`}>
              <div className="dy-bas"><h2>{d.ad}</h2>{g ? <span className="saat">{saat(g.zaman)}</span> : <span className="yok">Gönderilmedi</span>}</div>
              <div className="dy-alt"><span>{kisiler || d.ad}</span>{g?.gonderen && v.ofis.has(g.gonderen) && <em>yönetici girdi</em>}<button type="button" className="sessiz" onClick={() => ac(d.id)}>{g ? 'Düzelt' : 'Sayım gir'}</button></div>
              {g && <table>
                <thead><tr><th>Ürün</th><th>Dolu</th><th>Boş</th></tr></thead>
                <tbody>{satir.map((x) => (
                  <tr key={x.urun_id}><td>{x.urun?.ad}</td><td>{x.dolu_sayildi ? x.dolu : '—'}</td><td>{!x.bos_sayildi ? '—' : /ŞİŞMAN/.test(x.urun?.ad ?? '') ? <>{x.bos}<small style={{ display: 'block' }}>uzun + şişman</small></> : x.bos}</td></tr>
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
