import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { boy, kisaAd } from '../lib/tup'
import { useTaslak } from '../lib/useTaslak'
import { TURLER, TUR_AD, BOYLAR, BOY_AD } from './TupHesabi'
import './klasik.css'
import './tupHesabi.css'

// Bütün depolar tek sayfada, şu anki içerikleriyle. Ana depodaki araçlar ayrı listede; bakılan satır tiklenince yeşile döner.
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }
type Durum = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number; sayilan_dolu: number | null; sayilan_bos: number | null }
type Satir = { depo: number; sayildi: boolean; tur: string; boy: string; dolu: number; bos: number }
const HEP = new Set(['d2', 'dUzun', 'dŞiş.', 'd24', 'dDAM', 'b2', 'b12', 'b24', 'bDAM']) // boş olsa da duran sütunlar
const yaz = (n: number) => (n ? n.toLocaleString('tr-TR') : '')

export default function Depolar() {
  const gun = bugunIst()
  const [v, setV] = useState<{ depolar: Depo[]; l: Satir[] } | null>(null)
  const [hata, setHata] = useState('')
  const [tik, setTik, tikSil] = useTaslak<number[]>(`depoTik:${gun}`, [])
  const yukle = useCallback(async () => {
    const [d, s, u] = await Promise.all([
      sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).order('id'), sb.rpc('depo_durum', { p_gun: gun }), sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
    ])
    const e = d.error ?? s.error ?? u.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const ad = new Map((u.data as { id: number; ad: string }[]).map((x) => [x.id, x.ad]))
    const say = (sayilan: number | null, beklenen: number, devir: string | null) => sayilan ?? (devir ? beklenen : Math.max(0, beklenen)) // hiç sayılmamış depoda eksi adet gösterilmez
    setHata('')
    setV({ depolar: d.data as Depo[], l: ((s.data ?? []) as Durum[]).filter((x) => ad.has(x.urun_id)).map((x) => ({ depo: x.depo_id, sayildi: !!x.devir_gun || x.sayilan_dolu != null, tur: kisaAd(ad.get(x.urun_id)!), boy: boy(ad.get(x.urun_id)!), dolu: say(x.sayilan_dolu, x.beklenen_dolu, x.devir_gun), bos: say(x.sayilan_bos, x.beklenen_bos, x.devir_gun) })) })
  }, [gun])
  useEffect(() => { void yukle() }, [yukle])

  const l = v?.l ?? [], depolar = v?.depolar ?? []
  const ana = depolar.filter((d) => d.ana_depo).sort((a, b) => Number(a.tur === 'ana') - Number(b.tur === 'ana')), diger = depolar.filter((d) => !d.ana_depo)
  const dolular = TURLER.filter((c) => HEP.has(`d${c}`) || l.some((x) => x.tur === c && x.dolu)), boslar = BOYLAR.filter((c) => HEP.has(`b${c}`) || l.some((x) => x.boy === c && x.bos))
  const topla = (ids: number[], a: 'dolu' | 'bos', f: (x: Satir) => boolean) => l.reduce((t, x) => t + (ids.includes(x.depo) && f(x) ? x[a] : 0), 0)
  const tup = (x: Satir) => x.boy !== 'DAM'
  const hucre = (ids: number[]) => <>
    {dolular.filter((c) => c !== 'DAM').map((c) => <td key={`d${c}`}>{yaz(topla(ids, 'dolu', (x) => x.tur === c))}</td>)}<td className="dp-top">{yaz(topla(ids, 'dolu', tup))}</td>
    {boslar.filter((c) => c !== 'DAM').map((c) => <td key={`b${c}`}>{yaz(topla(ids, 'bos', (x) => x.boy === c))}</td>)}<td className="dp-top">{yaz(topla(ids, 'bos', tup))}</td>
    <td>{yaz(topla(ids, 'dolu', (x) => !tup(x)))}</td><td>{yaz(topla(ids, 'bos', (x) => !tup(x)))}</td>
  </>
  const bas = (ad: string, tikli: boolean) => <thead>
    <tr><th rowSpan={2} className="dp-ad">{tikli && <span className="dp-tik-bos" />}{ad}</th><th colSpan={dolular.length} className="dp-grup">DOLU</th><th colSpan={boslar.length} className="dp-grup">BOŞ</th><th colSpan={2} className="dp-grup">DAMACANA</th></tr>
    <tr>{dolular.filter((c) => c !== 'DAM').map((c) => <th key={`d${c}`}>{TUR_AD[c]}</th>)}<th className="dp-top">TOPLAM</th>{boslar.filter((c) => c !== 'DAM').map((c) => <th key={`b${c}`}>{BOY_AD[c]}</th>)}<th className="dp-top">TOPLAM</th><th>DOLU</th><th>BOŞ</th></tr>
  </thead>
  const isim = (d: Depo) => <>{d.tur === 'ana' ? `${d.ad} (araç dışı)` : d.ad}{!l.some((x) => x.depo === d.id && x.sayildi) && <small> hiç sayılmadı</small>}</>
  const degis = (id: number) => setTik(tik.includes(id) ? tik.filter((x) => x !== id) : [...tik, id])
  const anaIds = ana.map((d) => d.id), tikli = ana.filter((d) => tik.includes(d.id)).length
  return (
    <main className="klasik">
      <h1 className="k-baslik">DEPOLAR</h1>
      <div className="th" style={{ padding: '12px 16px 24px' }}>
        {hata ? <div className="k-mesaj hata">{hata}</div> : !v ? <p>Yükleniyor…</p> : <>
          <div className="th-bas"><b>Ana depodaki depolar</b><span>{tikli} / {ana.length} kontrol edildi</span>{tikli > 0 && <button className="k-btn beyaz" onClick={tikSil}>Tikleri kaldır</button>}<button className="k-btn mavi" onClick={() => void yukle()}>Yenile</button></div>
          <div className="th-kay"><table className="th-tablo dp-tablo">{bas('DEPO', true)}<tbody>
            {ana.map((d) => { const t = tik.includes(d.id); return <tr key={d.id} className={t ? 'dp-tikli' : undefined} onClick={() => degis(d.id)}>
              <td><label onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={t} onChange={() => degis(d.id)} aria-label={`${d.ad} kontrol edildi`} /><span>{isim(d)}</span></label></td>{hucre([d.id])}</tr> })}
            <tr className="vurgu"><td>ANA DEPO TOPLAMI</td>{hucre(anaIds)}</tr>
          </tbody></table></div>
          <div className="th-bas"><b>Diğer depolar</b></div>
          <div className="th-kay"><table className="th-tablo dp-tablo">{bas('DEPO', false)}<tbody>
            {diger.map((d) => <tr key={d.id}><td>{isim(d)}</td>{hucre([d.id])}</tr>)}
            <tr className="ara"><td>Diğer depolar toplamı</td>{hucre(diger.map((d) => d.id))}</tr>
            <tr className="vurgu"><td>BÜTÜN DEPOLAR (ana depo dahil)</td>{hucre(depolar.map((d) => d.id))}</tr>
          </tbody></table></div>
        </>}
      </div>
    </main>
  )
}
