import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, hataMetni } from '../lib/format'
import { gonder, sonHali, sonHaliYaz } from '../lib/gonder'
import { ONAY_AD, ONAY_SECIM, type MasrafOnay } from '../lib/masrafOnay'
import { useTaslak } from '../lib/useTaslak'

type Masraf = { id: number; tutar: number; aciklama: string | null; kalem: { ad: string } | null }
const sayiOku = (s: string) => { const n = Number(s.replace(/\s|₺/g, '').replace(/\./g, '').replace(',', '.')); return s.trim() === '' || Number.isNaN(n) ? null : n }

// Plasiyerin cebinden ödediği masraflar; merkez onaylayınca teslim edeceği nakitten düşülür
export default function Masraflarim({ plasiyer, gun, silebilir, degisti }: { silebilir: boolean; plasiyer: number; gun: string; degisti: () => void }) {
  const [kalemler, setKalemler] = useState<{ id: number; ad: string }[]>([])
  const [masraflar, setMasraflar] = useState<Masraf[]>([])
  const [onay, setOnay] = useState<MasrafOnay[]>([]) // onaylanmamış olanlar; kasaya girmez
  const [m, setM] = useTaslak(`gsmasraf:${plasiyer}:${gun}`, { kalem_id: '', tutar: '', aciklama: '' }) // eklenene kadar yazılan taslak kalır
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('masraf_kalemi').select('id, ad').eq('aktif', true).order('id').then(({ data }) => { if (data) sonHaliYaz('masrafKalemi', data); setKalemler(data ?? sonHali('masrafKalemi') ?? []) }) }, [])
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('masraf').select('id, tutar, aciklama, kalem:masraf_kalemi(ad)').eq('gun', gun).eq('plasiyer_id', plasiyer).eq('odeme', 'plasiyer_odedi').order('zaman')
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else setMasraflar((data ?? []) as unknown as Masraf[])
    const o = await sb.from('masraf_onay').select(ONAY_SECIM).eq('gun', gun).eq('plasiyer_id', plasiyer).neq('durum', 'onaylandi').order('zaman')
    if (o.error) hataKaydet(o.error); else setOnay((o.data ?? []) as unknown as MasrafOnay[])
  }, [gun, plasiyer])
  useEffect(() => { void yukle(); const f = () => { void yukle(); degisti() }; addEventListener('is-gitti', f); return () => removeEventListener('is-gitti', f) }, [yukle]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // merkez karar verince ekran kendiliğinden yenilensin
    const k = sb.channel(`masraf-onay-${plasiyer}-${gun}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'masraf_onay', filter: `plasiyer_id=eq.${plasiyer}` }, () => { void yukle(); degisti() }).subscribe()
    return () => { void sb.removeChannel(k) }
  }, [yukle]) // eslint-disable-line react-hooks/exhaustive-deps
  const [bekle, setBekle] = useState(false)
  const ekle = async () => {
    const tutar = sayiOku(m.tutar)
    if (!m.kalem_id || !tutar || tutar <= 0) return setHata('Masraf kalemi ve tutar girin.')
    setBekle(true)
    if (silebilir) {
      const { error } = await sb.from('masraf').insert({ gun, kalem_id: Number(m.kalem_id), tutar, aciklama: m.aciklama || null, odeme: 'plasiyer_odedi', plasiyer_id: plasiyer })
      setBekle(false)
      if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    } else { // plasiyerin telefonu: internet yoksa telefonda bekler
      const r = await gonder('masraf', { gun, kalem_id: m.kalem_id, tutar, aciklama: m.aciklama, plasiyer_id: plasiyer }, `Masraf · ${kalemler.find((k) => String(k.id) === String(m.kalem_id))?.ad ?? ''} · ${tl(tutar)}`)
      setBekle(false)
      if (r.durum === 'hata') { setHata(r.hata); return }
    }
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
      {onay.map((x) => <div key={`o${x.id}`} className="gs-satir"><span>{x.kalem?.ad}{x.aciklama ? ` · ${x.aciklama}` : ''}<small style={{ display: 'block', fontWeight: 700, color: x.durum === 'bekliyor' ? 'var(--turuncu-yazi)' : 'var(--kirmizi-yazi)' }}>{ONAY_AD[x.durum]}</small></span><b style={x.durum === 'bekliyor' ? undefined : { textDecoration: 'line-through' }}>{tl(x.tutar)}</b></div>)}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <select className="giris-kutu" style={{ flex: '1 1 120px' }} value={m.kalem_id} onChange={(e) => setM({ ...m, kalem_id: e.target.value })} aria-label="Masraf kalemi">
          <option value="">Kalem</option>{kalemler.map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
        </select>
        <input className="giris-kutu" style={{ flex: '1 1 90px' }} inputMode="decimal" placeholder="Tutar" value={m.tutar} onChange={(e) => setM({ ...m, tutar: e.target.value })} />
        <input className="giris-kutu" style={{ flex: '2 1 140px' }} placeholder="Açıklama" value={m.aciklama} onChange={(e) => setM({ ...m, aciklama: e.target.value })} />
        <button className="dugme koyu" disabled={bekle} onClick={ekle}>Ekle</button>
      </div>
      {!silebilir && <small className="soluk">Yazdığınız masraf merkez onaylayınca kasanızdan düşer.</small>}
      {!silebilir && masraflar.length > 0 && <small className="soluk">Yanlış girdiyseniz merkezi arayın, merkez düzeltir.</small>}
      {hata && <div className="uyari kirmizi">{hata}</div>}
    </div>
  )
}
