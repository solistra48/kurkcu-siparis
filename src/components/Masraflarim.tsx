import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, hataMetni } from '../lib/format'
import { useTaslak } from '../lib/useTaslak'

type Masraf = { id: number; tutar: number; aciklama: string | null; kalem: { ad: string } | null }
const sayiOku = (s: string) => { const n = Number(s.replace(/\s|₺/g, '').replace(/\./g, '').replace(',', '.')); return s.trim() === '' || Number.isNaN(n) ? null : n }

// Plasiyerin cebinden ödediği masraflar; teslim edeceği nakitten düşülür
export default function Masraflarim({ plasiyer, gun, silebilir, degisti }: { silebilir: boolean; plasiyer: number; gun: string; degisti: () => void }) {
  const [kalemler, setKalemler] = useState<{ id: number; ad: string }[]>([])
  const [masraflar, setMasraflar] = useState<Masraf[]>([])
  const [m, setM] = useTaslak(`gsmasraf:${plasiyer}:${gun}`, { kalem_id: '', tutar: '', aciklama: '' }) // eklenene kadar yazılan taslak kalır
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('masraf_kalemi').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setKalemler(data ?? [])) }, [])
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('masraf').select('id, tutar, aciklama, kalem:masraf_kalemi(ad)').eq('gun', gun).eq('plasiyer_id', plasiyer).eq('odeme', 'plasiyer_odedi').order('zaman')
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else setMasraflar((data ?? []) as unknown as Masraf[])
  }, [gun, plasiyer])
  useEffect(() => { void yukle() }, [yukle])
  const ekle = async () => {
    const tutar = sayiOku(m.tutar)
    if (!m.kalem_id || !tutar || tutar <= 0) return setHata('Masraf kalemi ve tutar girin.')
    const { error } = await sb.from('masraf').insert({ gun, kalem_id: Number(m.kalem_id), tutar, aciklama: m.aciklama || null, odeme: 'plasiyer_odedi', plasiyer_id: plasiyer })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setM({ kalem_id: m.kalem_id, tutar: '', aciklama: '' }); setHata(''); void yukle(); degisti()
  }
  const sil = async (id: number) => {
    if (!confirm('Masraf silinsin mi?')) return
    const { error } = await sb.from('masraf').delete().eq('id', id)
    if (error) setHata(hataMetni(error)); else { void yukle(); degisti() }
  }
  return (
    <div className="kart">
      <b>Masraflarım</b>
      {masraflar.map((x) => <div key={x.id} className="gs-satir"><span>{x.kalem?.ad}{x.aciklama ? ` · ${x.aciklama}` : ''}</span><span><b>{tl(x.tutar)}</b> {silebilir && <button className="dugme" style={{ padding: '2px 8px', color: 'var(--kirmizi)' }} onClick={() => sil(x.id)} aria-label="Masrafı sil">✕</button>}</span></div>)}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <select className="giris-kutu" style={{ flex: '1 1 120px' }} value={m.kalem_id} onChange={(e) => setM({ ...m, kalem_id: e.target.value })} aria-label="Masraf kalemi">
          <option value="">Kalem</option>{kalemler.map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
        </select>
        <input className="giris-kutu" style={{ flex: '1 1 90px' }} inputMode="decimal" placeholder="Tutar" value={m.tutar} onChange={(e) => setM({ ...m, tutar: e.target.value })} />
        <input className="giris-kutu" style={{ flex: '2 1 140px' }} placeholder="Açıklama" value={m.aciklama} onChange={(e) => setM({ ...m, aciklama: e.target.value })} />
        <button className="dugme koyu" onClick={ekle}>Ekle</button>
      </div>
      {!silebilir && masraflar.length > 0 && <small className="soluk">Yanlış girdiyseniz merkezi arayın, merkez düzeltir.</small>}
      {hata && <div className="uyari kirmizi">{hata}</div>}
    </div>
  )
}
