import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { bugunIst, oku, sayimTaslagi } from '../lib/depoKuyruk'
import { boy, kisaAd, tupSira } from '../lib/tup'
import { DepoOklu, kontrolSonucu, type Kontrol } from '../components/DepoKontrol'
import DepoRapor, { SECMELI } from '../components/DepoRapor'
import { TURLER, TUR_AD, BOYLAR, BOY_AD } from './TupHesabi'
import './klasik.css'
import './tupHesabi.css'

// Bütün depolar tek sayfada: seçilen günün içeriği, sayımı ve farkı. Sayım da buradan girilir. Sayılmayan depoda son sayım ve sonrasındaki hareketlerden kalan görünür.
// Ana depo ve araçları sayılmaz: açılış fişi + depo fişleriyle mevcut yürür; kontrol edilip tiklenince o günün sayımı olarak işlenir.
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }
type Durum = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number; sayilan_dolu: number | null; sayilan_bos: number | null }
type Gonderim = { depo_id: number; zaman: string; islem_notu: string | null; tikli: boolean }
type Satir = { depo: number; sayildi: boolean; tur: string; boy: string; dolu: number; bos: number }
const HEP = new Set(['d2', 'dUzun', 'dŞiş.', 'd24', 'dDAM', 'b2', 'b12', 'b24', 'bDAM']) // boş olsa da duran sütunlar
const yaz = (n: number) => (n ? n.toLocaleString('tr-TR') : '')

export default function Depolar({ ilkGun }: { ilkGun?: string }) {
  const [gun, setGun] = useState(/^\d{4}-\d\d-\d\d$/.test(ilkGun ?? '') ? ilkGun! : bugunIst())
  const [v, setV] = useState<{ depolar: Depo[]; l: Satir[]; kontrol: Kontrol[]; gon: Gonderim[]; urunler: { id: number; ad: string }[]; son: Record<number, string> } | null>(null)
  const [secili, setSecili] = useState<number | null>(null)
  const [sayAcik, setSayAcik] = useState(false)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState<number | null>(null)
  const [tikHata, setTikHata] = useState('')
  const yukle = useCallback(async () => {
    const [d, s, u, k, g] = await Promise.all([
      sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).order('id'), sb.rpc('depo_durum', { p_gun: gun }), sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
      sb.rpc('depo_kontrol', { p_gun: gun }), sb.from('depo_sayim_gonderim').select('depo_id, zaman, islem_notu, tikli').eq('gun', gun),
    ])
    const e = d.error ?? s.error ?? u.error ?? k.error ?? g.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const ad = new Map((u.data as { id: number; ad: string }[]).map((x) => [x.id, x.ad]))
    const say = (sayilan: number | null, beklenen: number, devir: string | null) => sayilan ?? (devir ? beklenen : Math.max(0, beklenen)) // hiç sayılmamış depoda eksi adet gösterilmez
    setHata('')
    const son: Record<number, string> = {}
    for (const x of (s.data ?? []) as Durum[]) if (x.devir_gun && x.devir_gun > (son[x.depo_id] ?? '')) son[x.depo_id] = x.devir_gun
    setV({ son, kontrol: (k.data ?? []) as Kontrol[], gon: g.data as Gonderim[], urunler: (u.data as { id: number; ad: string }[]).sort((a, b) => tupSira(a.ad) - tupSira(b.ad)), depolar: d.data as Depo[], l: ((s.data ?? []) as Durum[]).filter((x) => ad.has(x.urun_id)).map((x) => ({ depo: x.depo_id, sayildi: !!x.devir_gun || x.sayilan_dolu != null, tur: kisaAd(ad.get(x.urun_id)!), boy: boy(ad.get(x.urun_id)!), dolu: say(x.sayilan_dolu, x.beklenen_dolu, x.devir_gun), bos: say(x.sayilan_bos, x.beklenen_bos, x.devir_gun) })) })
  }, [gun])
  useEffect(() => { setV(null); setTikHata(''); void yukle() }, [yukle])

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
  const bas = (ad: string, tikli: boolean, son = 'SAYIM') => <thead>
    <tr><th rowSpan={2} className="dp-ad">{tikli && <span className="dp-tik-bos" />}{ad}</th><th colSpan={dolular.length} className="dp-grup">DOLU</th><th colSpan={boslar.length} className="dp-grup">BOŞ</th><th colSpan={2} className="dp-grup">DAMACANA</th><th rowSpan={2} className="dp-sayim">{son}</th></tr>
    <tr>{dolular.filter((c) => c !== 'DAM').map((c) => <th key={`d${c}`}>{TUR_AD[c]}</th>)}<th className="dp-top">TOPLAM</th>{boslar.filter((c) => c !== 'DAM').map((c) => <th key={`b${c}`}>{BOY_AD[c]}</th>)}<th className="dp-top">TOPLAM</th><th>DOLU</th><th>BOŞ</th></tr>
  </thead>
  const gon = (id: number) => v?.gon.find((x) => x.depo_id === id), kontrol = (id: number) => (v?.kontrol ?? []).filter((x) => x.depo_id === id)
  const girilir = gun >= bugunIst(6) && gun <= bugunIst()
  const ac = (id: number, say: boolean) => { setSecili(id); setSayAcik(girilir && (say || !!oku(sayimTaslagi(id, gun)))) }
  const sayim = (d: Depo) => {
    const g = gon(d.id), s = g ? kontrolSonucu(kontrol(d.id)) : null, f = s ? [...s.dolu, ...s.toplam.map((x) => `toplam ${x}`)] : []
    return <td className="dp-sayim" onClick={(e) => e.stopPropagation()}><div>{!g ? <span className="ad-bekle">{v?.son[d.id] ? `Son sayım ${tarih(v.son[d.id])}` : 'Hiç sayılmadı'}</span> : !s ? <span>İlk sayım {saat(g.zaman)}</span> : f.length ? <span className="th-eksik">{f.join(' · ')}</span> : <span className="th-tam">✓ Tutuyor</span>}
      {(g || girilir) && <button className={`k-btn ${g ? 'beyaz' : 'mavi'}`} onClick={() => ac(d.id, !g)}>{g ? 'Aç' : 'Sayım gir'}</button>}</div></td>
  }
  const isim = (d: Depo) => (d.tur === 'ana' ? `${d.ad} (araç dışı)` : d.ad)
  const degis = async (d: Depo) => {
    const g = gon(d.id)
    if (bekle || !girilir) return
    if (g && !g.tikli && !confirm(`${d.ad} için elle yazdığınız adetler silinsin mi? Mevcut yeniden fişlere göre hesaplanır.`)) return
    setBekle(d.id); setTikHata('')
    const { error } = await sb.rpc('depo_tik', { p_depo: d.id, p_gun: gun, p_tik: !g })
    if (error) { hataKaydet(error); setTikHata(hataMetni(error)) } else await yukle()
    setBekle(null)
  }
  const anaDurum = (d: Depo) => {
    const g = gon(d.id), s = g && !g.tikli ? kontrolSonucu(kontrol(d.id)) : null, f = s ? [...s.dolu, ...s.toplam.map((x) => `toplam ${x}`)] : []
    if (!g && !v?.son[d.id]) return <td className="dp-sayim" onClick={(e) => e.stopPropagation()}><div><span className="ad-bekle">Açılış fişi yok</span><button className="k-btn beyaz" onClick={() => { location.hash = '#fis/acilis' }}>Aç</button></div></td>
    return <td className="dp-sayim" onClick={(e) => e.stopPropagation()}><div>{!g ? <span /> : f.length ? <span className="th-eksik">{f.join(' · ')}</span> : <span className="th-tam">✓ Kontrol edildi {saat(g.zaman)}</span>}
      {(g || girilir) && <button className="k-btn beyaz" onClick={() => ac(d.id, true)}>{girilir ? 'Düzelt' : 'Aç'}</button>}</div></td>
  }
  const anaIds = ana.map((d) => d.id), tikli = ana.filter((d) => gon(d.id)).length
  const oynat = (n: number) => setGun(new Date(+new Date(gun) + n * 864e5).toISOString().slice(0, 10))
  const sd = depolar.find((d) => d.id === secili), arac = !!sd && sd.tur !== 'plasiyer'
  return (
    <main className="klasik">
      <h1 className="k-baslik">DEPOLAR</h1>
      <div className="th-arac">
        <button className="k-btn beyaz" onClick={() => oynat(-1)} aria-label="Önceki gün">‹</button>
        <input className="k-kutu" type="date" value={gun} max={bugunIst()} onChange={(e) => e.target.value && setGun(e.target.value)} aria-label="Tarih" />
        <button className="k-btn beyaz" disabled={gun >= bugunIst()} onClick={() => oynat(1)} aria-label="Sonraki gün">›</button>
        <button className="k-btn mavi" onClick={() => void yukle()}>Yenile</button>
      </div>
      <div className="th" style={{ padding: '12px 16px 24px' }}>
        {hata ? <div className="k-mesaj hata">{hata}</div> : !v ? <p>Yükleniyor…</p> : <>
          <div className="th-bas"><b>Ana depodaki depolar</b><span>{tikli} / {ana.length} kontrol edildi</span>{girilir && <span className="dp-ipucu">Adetler fişlerle kendiliğinden değişir. Kontrol ettiğinizi tikleyin, sayım olarak işlenir.</span>}</div>
          {tikHata && <div className="k-mesaj hata" role="alert">{tikHata}</div>}
          <div className="th-kay"><table className="th-tablo dp-tablo">{bas('DEPO', true, 'KONTROL')}<tbody>
            {ana.map((d) => { const t = !!gon(d.id); return <tr key={d.id} className={t ? 'dp-tikli' : undefined} onClick={() => void degis(d)}>
              <td><label onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={t} disabled={bekle != null || !girilir} onChange={() => void degis(d)} aria-label={`${d.ad} kontrol edildi`} /><span>{isim(d)}</span></label></td>{hucre([d.id])}{anaDurum(d)}</tr> })}
            <tr className="vurgu"><td>ANA DEPO TOPLAMI</td>{hucre(anaIds)}<td className="dp-sayim">{tikli} / {ana.length} kontrol edildi</td></tr>
          </tbody></table></div>
          <div className="th-bas"><b>Diğer depolar</b></div>
          <div className="th-kay"><table className="th-tablo dp-tablo">{bas('DEPO', false)}<tbody>
            {diger.map((d) => <tr key={d.id}><td>{isim(d)}</td>{hucre([d.id])}{sayim(d)}</tr>)}
            <tr className="ara"><td>Diğer depolar toplamı</td>{hucre(diger.map((d) => d.id))}<td /></tr>
            <tr className="vurgu"><td>BÜTÜN DEPOLAR (ana depo dahil)</td>{hucre(depolar.map((d) => d.id))}<td /></tr>
          </tbody></table></div>
        </>}
      </div>
      {v && sd && (
        <div className="pencere-arka"><div className="pencere hesap-al" role="dialog" aria-label={sd.ad}>
          <div className="ho-ust"><div><h2>{isim(sd)}</h2><span>{tarih(gun)}</span></div>
            {girilir && <button onClick={() => setSayAcik((s) => !s)}>{sayAcik ? 'Tabloya dön' : sd.ana_depo ? 'Adetleri düzelt' : gon(sd.id) ? 'Sayımı düzenle' : 'Sayımı gir'}</button>}
            <button onClick={() => setSecili(null)} aria-label="Kapat">✕</button></div>
          {sd.tur === 'ana' && <p className="ho-bilgi">Buraya yalnız araçların ve TIR'ların dışında kalan tüpleri yazın; araçlardakiler kendi satırında sayılıyor.</p>}
          {sayAcik ? <DepoRapor key={`${sd.id}-${gun}`} depo={sd} kisi="" plasiyer={null} gun={gun} ana={arac} mevcutla={sd.ana_depo} gonderildi={() => { setSayAcik(false); void yukle() }}
            beklenen={kontrol(sd.id).filter((x) => x.devir_gun).map((x) => ({ urun_id: x.urun_id, beklenen_dolu: x.olmali_dolu!, beklenen_bos: x.olmali_bos! }))} />
            : <DepoOklu satirlar={kontrol(sd.id)} standart={v.urunler.filter((u) => arac || !SECMELI.test(u.ad)).map((u) => ({ ...u, tup: true }))} geldi={!!gon(sd.id)} gun={gun} kisi="Sayılan" />}
          {gon(sd.id)?.islem_notu && <p className="ho-bilgi"><b>Sayım notu:</b> {gon(sd.id)!.islem_notu}</p>}
        </div></div>
      )}
    </main>
  )
}
