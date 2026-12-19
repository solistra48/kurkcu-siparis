import { useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih } from '../lib/format'
import { tabloExcel } from '../lib/borclu'

type Depo = { id: number; ad: string; tur: string; plasiyer_id: number | null }
type Urun = { id: number; ad: string; sira: number }
type D = {
  depo_id: number; urun_id: number
  devir_dolu: number; devir_bos: number; devir_arizali: number
  teslim_dolu: number; teslim_bos: number; teslim_arizali: number
  diger_dolu: number; diger_bos: number; diger_arizali: number
  beklenen_dolu: number; beklenen_bos: number; beklenen_arizali: number
  sayilan_dolu: number | null; sayilan_bos: number | null; sayilan_arizali: number | null
}

// Excel'deki kısa sütun adları
export function kisaAd(ad: string) {
  const a = ad.toLocaleUpperCase('tr-TR')
  if (a.includes('DAMACANA')) return 'DAM'
  if (a.includes('MARİN')) return '2 Marin'
  if (a.startsWith('2 KG')) return '2'
  if (a.includes('UZUN')) return 'Uzun'
  if (a.includes('İZOMAX')) return '12 İZO'
  if (a.includes('ŞİŞMAN')) return 'Şiş.'
  if (a.includes('PROMAX')) return '24 PRO'
  if (a.startsWith('24 KG')) return '24'
  if (a.includes('PROPAN')) return 'PR'
  if (a.startsWith('45 KG')) return '45'
  return ad
}
// Boşlar tüp boyuna göre toplanır (12'lik boş uzun/şişman/izomax için ortaktır)
export function boy(ad: string) {
  const a = ad.toLocaleUpperCase('tr-TR')
  if (a.includes('DAMACANA')) return 'DAM'
  const m = a.match(/^(\d+)\s*KG/)
  return m ? m[1] : 'Diğer'
}
const SIRA = ['2', '2 Marin', 'Uzun', '12 İZO', 'Şiş.', '24', '24 PRO', '45', 'PR', 'DAM']
// Depo uygulamasındaki ürün sırası; diğer ürünler sonda
export const tupSira = (ad: string) => { const i = SIRA.indexOf(kisaAd(ad)); return i < 0 ? 99 : i }
const BOYLAR = ['2', '12', '24', '45', 'DAM']

const Fark = ({ n }: { n: number }) => (
  <b style={{ color: n < 0 ? 'var(--kirmizi)' : n > 0 ? 'var(--yesil)' : undefined }}>
    {n === 0 ? 'Tam' : `${n > 0 ? '+' : ''}${n} ${n < 0 ? 'eksik' : 'fazla'}`}
  </b>
)

export default function SayimOzeti({ gun, depolar, urunler }: { gun: string; depolar: Depo[]; urunler: Urun[] }) {
  const [durum, setDurum] = useState<D[] | null>(null)
  const [gonderen, setGonderen] = useState<Set<number>>(new Set())
  const [hata, setHata] = useState('')

  useEffect(() => {
    setDurum(null)
    Promise.all([sb.rpc('depo_durum', { p_gun: gun }), sb.from('depo_sayim_gonderim').select('depo_id').eq('gun', gun)]).then(([d, g]) => {
      const e = d.error ?? g.error
      if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
      setDurum((d.data ?? []) as D[]); setGonderen(new Set((g.data ?? []).map((x: { depo_id: number }) => x.depo_id)))
    })
  }, [gun])

  const urunSirali = useMemo(() => [...urunler].sort((a, b) => {
    const i = SIRA.indexOf(kisaAd(a.ad)), j = SIRA.indexOf(kisaAd(b.ad))
    return (i < 0 ? 99 : i) - (j < 0 ? 99 : j)
  }), [urunler])

  if (hata) return <div className="uyari kirmizi">{hata}</div>
  if (!durum) return <p className="soluk">Yükleniyor…</p>

  const urunAd = new Map(urunler.map((u) => [u.id, u.ad]))
  const say = (x: D, a: 'dolu' | 'bos' | 'arizali') => x[`sayilan_${a}`] ?? x[`beklenen_${a}`]
  const top = (f: (x: D) => number, urun?: number, depo?: number) =>
    durum.filter((x) => (urun == null || x.urun_id === urun) && (depo == null || x.depo_id === depo)).reduce((t, x) => t + f(x), 0)

  const depoSatir = depolar.filter((d) => durum.some((x) => x.depo_id === d.id && (say(x, 'dolu') || say(x, 'bos') || say(x, 'arizali'))))
  const sayimsiz = depoSatir.filter((d) => !gonderen.has(d.id))

  // Dolu hesabı (ürün bazında, bütün depolar)
  const hesap = urunSirali.map((u) => {
    const devir = top((x) => x.devir_dolu, u.id)
    const giren = top((x) => x.diger_dolu, u.id)
    const devirTop = devir + giren
    const mevcut = top((x) => say(x, 'dolu'), u.id)
    const satisSayim = devirTop - mevcut
    const satisProgram = -top((x) => x.teslim_dolu, u.id)
    return { u, devir, giren, devirTop, mevcut, satisSayim, satisProgram, fark: satisProgram - satisSayim }
  })

  // Genel kontrol (boy bazında dolu + boş; arızalı tüp dolunun içindedir)
  const kontrol = BOYLAR.map((b) => {
    const ids = urunler.filter((u) => boy(u.ad) === b).map((u) => u.id)
    const f = (g: (x: D) => number) => durum.filter((x) => ids.includes(x.urun_id)).reduce((t, x) => t + g(x), 0)
    const dolu = f((x) => say(x, 'dolu')), bos = f((x) => say(x, 'bos')), ariz = f((x) => say(x, 'arizali'))
    const beklenen = f((x) => x.beklenen_dolu + x.beklenen_bos)
    const devir = f((x) => x.devir_dolu + x.devir_bos)
    return { b, dolu, bos, ariz, mevcut: dolu + bos, beklenen, devir, fark: dolu + bos - beklenen }
  }).filter((k) => k.mevcut || k.beklenen)

  const excel = () => {
    const bos = [''] as (string | number)[]
    const satirlar: (string | number | null)[][] = [
      ['DOLU HESABI', ...hesap.map((h) => kisaAd(h.u.ad))],
      ['Devir dolu', ...hesap.map((h) => h.devir)],
      ['Dolum / iade / düzeltme', ...hesap.map((h) => h.giren)],
      ['Devir toplam', ...hesap.map((h) => h.devirTop)],
      ['Mevcut dolu (sayım)', ...hesap.map((h) => h.mevcut)],
      ['Satış (sayıma göre)', ...hesap.map((h) => h.satisSayim)],
      ['Satış (teslim edilen)', ...hesap.map((h) => h.satisProgram)],
      ["Fark (eksi = eksik)", ...hesap.map((h) => h.fark)],
      bos,
      ['MEVCUT DOLULAR', ...hesap.map((h) => kisaAd(h.u.ad))],
      ...depoSatir.map((d) => [d.ad, ...hesap.map((h) => top((x) => say(x, 'dolu'), h.u.id, d.id))]),
      ['Toplam', ...hesap.map((h) => h.mevcut)],
      bos,
      ['MEVCUT BOŞLAR', ...BOYLAR, 'Dolunun içinde arızalı'],
      ...depoSatir.map((d) => [d.ad, ...BOYLAR.map((b) => top((x) => (boy(urunAd.get(x.urun_id) ?? '') === b ? say(x, 'bos') : 0), undefined, d.id)), top((x) => say(x, 'arizali'), undefined, d.id)]),
      bos,
      ['GENEL KONTROL', 'Mevcut dolu', 'Mevcut boş', 'Dolunun içinde arızalı', 'Genel toplam', 'Olması gereken', 'Fark'],
      ...kontrol.map((k) => [k.b, k.dolu, k.bos, k.ariz, k.mevcut, k.beklenen, k.fark]),
    ]
    tabloExcel(`tup-sayim-${gun}`, `Tüp sayım özeti · ${tarih(gun)}`, Array(12).fill(''), satirlar)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="kart" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <b style={{ marginRight: 'auto' }}>Tüp sayım özeti · {tarih(gun)}</b>
        <button className="dugme ana" onClick={excel}>Excel</button>
        <button className="dugme" onClick={() => window.print()}>Yazdır</button>
        {sayimsiz.length > 0 && <div className="uyari turuncu" style={{ width: '100%' }}>Sayım göndermeyen: {sayimsiz.map((d) => d.ad).join(', ')}. Bu depolar programın beklediği rakamla hesaba katıldı.</div>}
      </div>

      <div className="kart">
        <h3 style={{ fontSize: 16 }}>Dolu hesabı</h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="sayim-tablo dokum">
            <thead><tr><th></th>{hesap.map((h) => <th key={h.u.id}>{kisaAd(h.u.ad)}</th>)}</tr></thead>
            <tbody>
              <tr><td>Devir dolu</td>{hesap.map((h) => <td key={h.u.id}>{h.devir}</td>)}</tr>
              <tr><td>+ Dolum / iade / düzeltme</td>{hesap.map((h) => <td key={h.u.id}>{h.giren || ''}</td>)}</tr>
              <tr><td><b>Devir toplam</b></td>{hesap.map((h) => <td key={h.u.id}><b>{h.devirTop}</b></td>)}</tr>
              <tr><td>Mevcut dolu (sayım)</td>{hesap.map((h) => <td key={h.u.id}>{h.mevcut}</td>)}</tr>
              <tr style={{ background: 'var(--zemin2, #F3F6FA)' }}><td><b>Satış (sayıma göre)</b></td>{hesap.map((h) => <td key={h.u.id}><b>{h.satisSayim}</b></td>)}</tr>
              <tr><td>Satış (teslim edilen)</td>{hesap.map((h) => <td key={h.u.id}>{h.satisProgram}</td>)}</tr>
              <tr><td><b>Fark</b></td>{hesap.map((h) => <td key={h.u.id}><Fark n={h.fark} /></td>)}</tr>
            </tbody>
          </table>
        </div>
        <span className="soluk kucuk">Satış (sayıma göre) = devir toplam − akşam sayılan dolu. Programdaki teslimlerden fazlaysa tüp eksiktir.</span>
      </div>

      <div className="kart">
        <h3 style={{ fontSize: 16 }}>Mevcut dolular</h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="sayim-tablo dokum">
            <thead><tr><th>Depo</th>{hesap.map((h) => <th key={h.u.id}>{kisaAd(h.u.ad)}</th>)}</tr></thead>
            <tbody>
              {depoSatir.map((d) => <tr key={d.id}><td>{d.ad}{!gonderen.has(d.id) && <span className="soluk kucuk"> (sayım yok)</span>}</td>
                {hesap.map((h) => { const n = top((x) => say(x, 'dolu'), h.u.id, d.id); return <td key={h.u.id}>{n || ''}</td> })}</tr>)}
            </tbody>
            <tfoot><tr><td><b>Toplam</b></td>{hesap.map((h) => <td key={h.u.id}><b>{h.mevcut}</b></td>)}</tr></tfoot>
          </table>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start' }}>
        <div className="kart" style={{ flex: '1 1 380px' }}>
          <h3 style={{ fontSize: 16 }}>Mevcut boşlar</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="sayim-tablo dokum">
              <thead><tr><th>Depo</th>{BOYLAR.map((b) => <th key={b}>{b}</th>)}<th>Dolunun içinde arızalı</th></tr></thead>
              <tbody>
                {depoSatir.map((d) => <tr key={d.id}><td>{d.ad}</td>
                  {BOYLAR.map((b) => { const n = top((x) => (boy(urunAd.get(x.urun_id) ?? '') === b ? say(x, 'bos') : 0), undefined, d.id); return <td key={b}>{n || ''}</td> })}
                  <td>{top((x) => say(x, 'arizali'), undefined, d.id) || ''}</td></tr>)}
              </tbody>
              <tfoot><tr><td><b>Toplam</b></td>{BOYLAR.map((b) => <td key={b}><b>{kontrol.find((k) => k.b === b)?.bos ?? 0}</b></td>)}<td><b>{kontrol.reduce((t, k) => t + k.ariz, 0)}</b></td></tr></tfoot>
            </table>
          </div>
        </div>
        <div className="kart" style={{ flex: '1 1 380px' }}>
          <h3 style={{ fontSize: 16 }}>Genel kontrol</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="sayim-tablo dokum">
              <thead><tr><th></th>{kontrol.map((k) => <th key={k.b}>{k.b}</th>)}</tr></thead>
              <tbody>
                <tr><td>Dünkü toplam</td>{kontrol.map((k) => <td key={k.b}>{k.devir}</td>)}</tr>
                <tr><td>Olması gereken</td>{kontrol.map((k) => <td key={k.b}>{k.beklenen}</td>)}</tr>
                <tr><td>Mevcut dolu</td>{kontrol.map((k) => <td key={k.b}>{k.dolu}</td>)}</tr>
                <tr><td>Mevcut boş</td>{kontrol.map((k) => <td key={k.b}>{k.bos}</td>)}</tr>
                {kontrol.some((k) => k.ariz) && <tr><td>(dolunun içinde arızalı)</td>{kontrol.map((k) => <td key={k.b}>{k.ariz}</td>)}</tr>}
                <tr><td><b>Genel toplam</b></td>{kontrol.map((k) => <td key={k.b}><b>{k.mevcut}</b></td>)}</tr>
                <tr><td><b>Durum</b></td>{kontrol.map((k) => <td key={k.b}><Fark n={k.fark} /></td>)}</tr>
              </tbody>
            </table>
          </div>
          <span className="soluk kucuk">Olması gereken = dünkü dolu + boş, alım, emanet, depozito ve iade hareketleriyle. Satılan dolunun yerine boşu gelir, toplam değişmez.</span>
        </div>
      </div>
    </div>
  )
}
