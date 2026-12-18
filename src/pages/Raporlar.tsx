import { useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl, tarih } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import YonetimRaporu from './YonetimRaporu'
import TahsilatRaporu from './TahsilatRaporu'
import MusteriAramalari from './MusteriAramalari'

type Satis = { grup: string; urun_id: number; urun: string; adet: number; tutar: number; siparis_sayisi: number; bos_alinan: number; depozitli: number; emanet: number; arizali: number }
type Pers = { plasiyer_id: number; ad: string; tur: string; gun_sayisi: number; teslim_sayisi: number; tup_adet: number; su_adet: number; diger_adet: number; ciro: number; nakit: number; kart: number; havale: number; cari: number; tahsilat: number; masraf: number; ort_dk: number | null; gec_45: number }
type Alan = { ad: string; siparis_sayisi: number; teslim_sayisi: number; iptal_sayisi: number; ciro: number }

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const ayAraligi = (ay: string) => { // "2026-12" → [ilk gün, son gün]
  const [y, m] = ay.split('-').map(Number)
  const son = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [`${ay}-01`, `${ay}-${String(son).padStart(2, '0')}`] as const
}
const oncekiAy = (ay: string) => { const [y, m] = ay.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}` }
const ayAdi = (ay: string) => `${AYLAR[Number(ay.slice(5)) - 1]} ${ay.slice(0, 4)}`
const n = (x: unknown) => Number(x ?? 0)
const adetYaz = (x: unknown) => n(x).toLocaleString('tr-TR', { maximumFractionDigits: 2 })

export default function Raporlar({ yonetici, alt, setAlt }: { yonetici: boolean; alt: string; setAlt: (s: string) => void }) {
  const sekme = ['tahsilat', 'satis', 'personel', 'arama'].includes(alt) ? alt : 'yonetim'
  const setSekme = setAlt
  return (
    <main className="sayfa" style={{ maxWidth: 1200, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 20, marginRight: 'auto' }}>Raporlar</h1>
        <div className="secim" style={{ minWidth: 760 }}>
          <button className={sekme === 'yonetim' ? 'acik' : ''} onClick={() => setSekme('yonetim')}>Yönetim raporu</button>
          <button className={sekme === 'tahsilat' ? 'acik' : ''} onClick={() => setSekme('tahsilat')}>Tahsilat raporu</button>
          <button className={sekme === 'satis' ? 'acik' : ''} onClick={() => setSekme('satis')}>Stok satış raporu</button>
          <button className={sekme === 'personel' ? 'acik' : ''} onClick={() => setSekme('personel')}>Personel raporu (aylık)</button>
          <button className={sekme === 'arama' ? 'acik' : ''} onClick={() => setSekme('arama')}>Müşteri aramaları</button>
        </div>
      </div>
      {sekme === 'yonetim' ? <YonetimRaporu yonetici={yonetici} /> : sekme === 'tahsilat' ? <TahsilatRaporu /> : sekme === 'satis' ? <StokSatis /> : sekme === 'arama' ? <MusteriAramalari /> : <PersonelRaporu />}
    </main>
  )
}

function StokSatis() {
  const [bas, setBas] = useState(bugun().slice(0, 8) + '01')
  const [bit, setBit] = useState(bugun())
  const [plasiyer, setPlasiyer] = useState<number | ''>('')
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [veri, setVeri] = useState<Satis[] | null>(null)
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('plasiyer').select('id, ad').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPlasiyerler(data ?? [])) }, [])
  useEffect(() => {
    setVeri(null); setHata('')
    sb.rpc('stok_satis_raporu', { p_bas: bas, p_bit: bit, p_plasiyer: plasiyer || null }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)); setVeri([]) } else setVeri((data ?? []) as Satis[])
    })
  }, [bas, bit, plasiyer])
  const gruplar = useMemo(() => {
    const m = new Map<string, Satis[]>()
    for (const s of veri ?? []) m.set(s.grup, [...(m.get(s.grup) ?? []), s])
    return [...m]
  }, [veri])
  const toplam = (veri ?? []).reduce((t, s) => t + n(s.tutar), 0)
  const hizli = (b: string, e: string) => { setBas(b); setBit(e) }
  const buAy = bugun().slice(0, 7)
  const excel = () => tabloExcel(`stok-satis-${bas}-${bit}`, `Stok satış raporu ${tarih(bas)} – ${tarih(bit)}${plasiyer ? ' · ' + plasiyerler.find((p) => p.id === plasiyer)?.ad : ''}`,
    ['Grup', 'Ürün', 'Adet', 'Tutar', 'Ort. fiyat', 'Sipariş', 'Boş alınan', 'Depozitli', 'Emanet', 'Arızalı'],
    (veri ?? []).map((s) => [s.grup, s.urun, n(s.adet), n(s.tutar), n(s.adet) ? Math.round(n(s.tutar) / n(s.adet) * 100) / 100 : 0, s.siparis_sayisi, n(s.bos_alinan), n(s.depozitli), n(s.emanet), n(s.arizali)]))
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
        <button className="dugme" onClick={() => hizli(bugun(), bugun())}>Bugün</button>
        <button className="dugme" onClick={() => hizli(...ayAraligi(buAy))}>Bu ay</button>
        <button className="dugme" onClick={() => hizli(...ayAraligi(oncekiAy(buAy)))}>Geçen ay</button>
        <select className="giris-kutu" style={{ width: 'auto' }} value={plasiyer} onChange={(e) => setPlasiyer(Number(e.target.value) || '')} aria-label="Plasiyer">
          <option value="">Tüm plasiyerler</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
        </select>
        <button className="dugme ana" style={{ marginLeft: 'auto' }} disabled={!veri?.length} onClick={excel}>Excel</button>
      </div>
      <p className="soluk" style={{ margin: 0 }}>Teslim edilen siparişlerden, teslim tarihine göre.</p>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!veri ? <p>Yükleniyor…</p> : !veri.length ? <p className="soluk">Bu aralıkta satış yok.</p> : (
        <table className="liste">
          <thead><tr><th>Ürün</th><th style={{ textAlign: 'right' }}>Adet</th><th style={{ textAlign: 'right' }}>Tutar</th><th style={{ textAlign: 'right' }}>Ort. fiyat</th><th style={{ textAlign: 'right' }}>Sipariş</th><th style={{ textAlign: 'right' }}>Boş alınan</th><th style={{ textAlign: 'right' }}>Depozitli</th><th style={{ textAlign: 'right' }}>Emanet</th><th style={{ textAlign: 'right' }}>Arızalı</th></tr></thead>
          <tbody>
            {gruplar.map(([g, l]) => {
              const gt = l.reduce((t, s) => t + n(s.tutar), 0), ga = l.reduce((t, s) => t + n(s.adet), 0)
              return [
                <tr key={g} style={{ background: '#EEF2F7', fontWeight: 700 }}><td>{g}</td><td style={{ textAlign: 'right' }}>{adetYaz(ga)}</td><td style={{ textAlign: 'right' }}>{tl(gt)}</td><td colSpan={6} /></tr>,
                ...l.map((s) => (
                  <tr key={s.urun_id}>
                    <td style={{ paddingLeft: 18 }}>{s.urun}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.adet)}</td>
                    <td style={{ textAlign: 'right' }}>{tl(s.tutar)}</td>
                    <td style={{ textAlign: 'right' }}>{n(s.adet) ? tl(n(s.tutar) / n(s.adet)) : ''}</td>
                    <td style={{ textAlign: 'right' }}>{s.siparis_sayisi}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.bos_alinan) === '0' ? '' : adetYaz(s.bos_alinan)}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.depozitli) === '0' ? '' : adetYaz(s.depozitli)}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.emanet) === '0' ? '' : adetYaz(s.emanet)}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.arizali) === '0' ? '' : adetYaz(s.arizali)}</td>
                  </tr>
                )),
              ]
            })}
            <tr style={{ fontWeight: 800, borderTop: '2px solid #0F1B2D' }}><td>TOPLAM</td><td /><td style={{ textAlign: 'right' }}>{tl(toplam)}</td><td colSpan={6} /></tr>
          </tbody>
        </table>
      )}
    </div>
  )
}

function PersonelRaporu() {
  const [ay, setAy] = useState(bugun().slice(0, 7))
  const [veri, setVeri] = useState<Pers[] | null>(null)
  const [onceki, setOnceki] = useState<Pers[]>([])
  const [alanlar, setAlanlar] = useState<Alan[]>([])
  const [hata, setHata] = useState('')
  useEffect(() => {
    const [b, e] = ayAraligi(ay), [ob, oe] = ayAraligi(oncekiAy(ay))
    setVeri(null); setHata('')
    Promise.all([
      sb.rpc('personel_raporu', { p_bas: b, p_bit: e }),
      sb.rpc('personel_raporu', { p_bas: ob, p_bit: oe }),
      sb.rpc('siparis_alan_raporu', { p_bas: b, p_bit: e }),
    ]).then(([a, o, s]) => {
      const err = a.error ?? o.error ?? s.error
      if (err) { hataKaydet(err); setHata(hataMetni(err)) }
      setVeri((a.data ?? []) as Pers[]); setOnceki((o.data ?? []) as Pers[]); setAlanlar((s.data ?? []) as Alan[])
    })
  }, [ay])
  const satanlar = (veri ?? []).filter((p) => p.tur !== 'tahsilatci' || n(p.tahsilat))
  const toplamCiro = satanlar.reduce((t, p) => t + n(p.ciro), 0)
  const fark = (p: Pers) => {
    const o = onceki.find((x) => x.plasiyer_id === p.plasiyer_id)
    if (!o || !n(o.ciro)) return null
    return Math.round(((n(p.ciro) - n(o.ciro)) / n(o.ciro)) * 100)
  }
  const excel = () => tabloExcel(`personel-raporu-${ay}`, `Personel raporu · ${ayAdi(ay)}`,
    ['Personel', 'Çalıştığı gün', 'Teslim', 'Tüp adet', 'Su adet', 'Diğer adet', 'Ciro', 'Ciro payı %', 'Nakit', 'Kart', 'Havale', 'Veresiye (cari)', 'Tahsilat', 'Masraf', 'Net katkı (ciro − masraf)', 'Ort. süre dk', '45 dk üstü', 'Önceki aya göre %'],
    satanlar.map((p) => [p.ad, p.gun_sayisi, p.teslim_sayisi, n(p.tup_adet), n(p.su_adet), n(p.diger_adet), n(p.ciro), toplamCiro ? Math.round(n(p.ciro) / toplamCiro * 1000) / 10 : 0, n(p.nakit), n(p.kart), n(p.havale), n(p.cari), n(p.tahsilat), n(p.masraf), n(p.ciro) - n(p.masraf), p.ort_dk, p.gec_45, fark(p)]))
  const sag = { textAlign: 'right' as const }
  return (
    <>
      <div className="kart">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="month" className="giris-kutu" style={{ width: 'auto' }} value={ay} max={bugun().slice(0, 7)} onChange={(e) => e.target.value && setAy(e.target.value)} aria-label="Ay" />
          <button className="dugme" onClick={() => setAy(oncekiAy(ay))}>‹ Önceki ay</button>
          <b style={{ marginLeft: 8 }}>{ayAdi(ay)}</b>
          <span className="soluk">· toplam ciro {tl(toplamCiro)}</span>
          <button className="dugme ana" style={{ marginLeft: 'auto' }} disabled={!satanlar.length} onClick={excel}>Excel</button>
        </div>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {!veri ? <p>Yükleniyor…</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="liste">
              <thead><tr>
                <th>Plasiyer</th><th style={sag}>Gün</th><th style={sag}>Teslim</th><th style={sag}>Tüp</th><th style={sag}>Su</th>
                <th style={sag}>Ciro</th><th style={sag}>Pay</th><th style={sag}>Nakit</th><th style={sag}>Kart</th><th style={sag}>Veresiye</th>
                <th style={sag}>Tahsilat</th><th style={sag}>Masraf</th><th style={sag}>Net katkı</th><th style={sag}>Ort. süre</th><th style={sag}>45 dk+</th><th style={sag}>Önceki ay</th>
              </tr></thead>
              <tbody>
                {satanlar.map((p) => {
                  const f = fark(p)
                  return (
                    <tr key={p.plasiyer_id}>
                      <td><b>{p.ad}</b>{p.tur !== 'plasiyer' && <small className="soluk"> · {p.tur === 'arac' ? 'araç' : 'tahsilatçı'}</small>}</td>
                      <td style={sag}>{p.gun_sayisi || ''}</td><td style={sag}>{p.teslim_sayisi || ''}</td>
                      <td style={sag}>{adetYaz(p.tup_adet)}</td><td style={sag}>{adetYaz(p.su_adet)}</td>
                      <td style={{ ...sag, fontWeight: 700 }}>{tl(p.ciro)}</td>
                      <td style={sag}>{toplamCiro ? `%${(n(p.ciro) / toplamCiro * 100).toFixed(1)}` : ''}</td>
                      <td style={sag}>{tl(p.nakit)}</td><td style={sag}>{tl(n(p.kart) + n(p.havale))}</td><td style={sag}>{tl(p.cari)}</td>
                      <td style={sag}>{tl(p.tahsilat)}</td><td style={sag}>{tl(p.masraf)}</td>
                      <td style={{ ...sag, fontWeight: 700 }}>{tl(n(p.ciro) - n(p.masraf))}</td>
                      <td style={sag}>{p.ort_dk != null ? `${p.ort_dk} dk` : ''}</td><td style={sag}>{p.gec_45 || ''}</td>
                      <td style={{ ...sag, color: f == null ? undefined : f >= 0 ? '#15803D' : '#B91C1C' }}>{f == null ? '–' : `${f >= 0 ? '▲' : '▼'} %${Math.abs(f)}`}</td>
                    </tr>
                  )
                })}
                {!satanlar.length && <tr><td colSpan={16} className="soluk">Bu ay kayıt yok.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <small className="soluk">Ciro: teslim edilen siparişler. Net katkı: ciro eksi plasiyerin girdiği masraflar. Önceki ay: ciroya göre değişim.</small>
      </div>
      <div className="kart">
        <h2 style={{ fontSize: 16, margin: 0 }}>Sipariş alan personel · {ayAdi(ay)}</h2>
        {!alanlar.length ? <p className="soluk">Bu ay sipariş kaydı yok.</p> : (
          <table className="liste">
            <thead><tr><th>Personel</th><th style={sag}>Aldığı sipariş</th><th style={sag}>Teslim edilen</th><th style={sag}>İptal</th><th style={sag}>Teslim edilenlerin cirosu</th></tr></thead>
            <tbody>{alanlar.map((a) => <tr key={a.ad}><td><b>{a.ad}</b></td><td style={sag}>{a.siparis_sayisi}</td><td style={sag}>{a.teslim_sayisi}</td><td style={sag}>{a.iptal_sayisi || ''}</td><td style={sag}>{tl(a.ciro)}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </>
  )
}
