import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { bugunIst, sayimTaslagi, oku } from '../lib/depoKuyruk'
import { boy, kisaAd, tupSira } from '../lib/tup'
import { DepoOklu, kontrolSonucu, type Kontrol } from '../components/DepoKontrol'
import DepoRapor from '../components/DepoRapor'
import { TURLER, TUR_AD, BOYLAR, BOY_AD } from './TupHesabi'
import './klasik.css'
import './tupHesabi.css'

// Ana depo ve içindeki araçlar (depo.ana_depo): her biri ayrı depo, en altta toplamı. Sayım girilmeden de sistemdeki kalan görünür.
type Depo = { id: number; ad: string; tur: string }
type Durum = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number; sayilan_dolu: number | null; sayilan_bos: number | null }
type Urun = { id: number; ad: string }
type Gonderim = { depo_id: number; zaman: string; islem_notu: string | null }

const yaz = (n: number) => (n ? n.toLocaleString('tr-TR') : '')
export default function AnaDepo({ ilkGun, kasayaGit }: { ilkGun?: string; kasayaGit: () => void }) {
  const [gun, setGun] = useState(/^\d{4}-\d\d-\d\d$/.test(ilkGun ?? '') ? ilkGun! : bugunIst())
  const [v, setV] = useState<{ depolar: Depo[]; durum: Durum[]; kontrol: Kontrol[]; gon: Gonderim[]; urunler: Urun[] } | null>(null)
  const [hata, setHata] = useState('')
  const [secili, setSecili] = useState<number | null>(null)
  const [say, setSay] = useState(false)
  const yukle = useCallback(async () => {
    const [d, s, k, g, u] = await Promise.all([
      sb.from('depo').select('id, ad, tur').eq('ana_depo', true).eq('aktif', true).order('id'), sb.rpc('depo_durum', { p_gun: gun }), sb.rpc('depo_kontrol', { p_gun: gun }),
      sb.from('depo_sayim_gonderim').select('depo_id, zaman, islem_notu').eq('gun', gun), sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
    ])
    const e = d.error ?? s.error ?? k.error ?? g.error ?? u.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setHata('')
    // Araçlar üstte, araçların dışında kalan ANA DEPO en altta
    setV({ depolar: (d.data as Depo[]).sort((a, b) => Number(a.tur === 'ana') - Number(b.tur === 'ana') || a.id - b.id), durum: (s.data ?? []) as Durum[], kontrol: (k.data ?? []) as Kontrol[], gon: g.data as Gonderim[], urunler: (u.data as Urun[]).sort((a, b) => tupSira(a.ad) - tupSira(b.ad)) })
  }, [gun])
  useEffect(() => { setV(null); void yukle() }, [yukle])
  const oynat = (k: number) => setGun(new Date(+new Date(gun) + k * 864e5).toISOString().slice(0, 10))
  const ac = (id: number) => { setSecili(id); setSay(!!oku(sayimTaslagi(id, gun))) }
  const girilir = gun >= bugunIst(6) && gun <= bugunIst()

  const adlar = new Map(v?.urunler.map((u) => [u.id, u.ad]))
  const ids = new Set(v?.depolar.map((d) => d.id))
  const l = (v?.durum ?? []).filter((x) => ids.has(x.depo_id) && adlar.has(x.urun_id)).map((x) => ({ depo: x.depo_id, tur: kisaAd(adlar.get(x.urun_id)!), boy: boy(adlar.get(x.urun_id)!), dolu: x.sayilan_dolu ?? (x.devir_gun ? x.beklenen_dolu : Math.max(0, x.beklenen_dolu)), bos: x.sayilan_bos ?? (x.devir_gun ? x.beklenen_bos : Math.max(0, x.beklenen_bos)) })) // hiç sayılmamış depoda eksi adet gösterilmez
  const top = (a: 'dolu' | 'bos', f: (x: (typeof l)[0]) => boolean) => l.reduce((t, x) => t + (f(x) ? x[a] : 0), 0)
  const tup = (x: { boy: string }) => x.boy !== 'DAM'
  const gon = (id: number) => v?.gon.find((x) => x.depo_id === id)
  const kontrol = (id: number) => (v?.kontrol ?? []).filter((x) => x.depo_id === id)
  const ad = (d: Depo) => (d.tur === 'ana' ? `${d.ad} (araç dışı)` : d.ad)
  const durum = (d: Depo) => {
    const g = gon(d.id), s = g ? kontrolSonucu(kontrol(d.id)) : null, son = (v?.durum ?? []).filter((x) => x.depo_id === d.id && x.devir_gun).map((x) => x.devir_gun!).sort().pop()
    if (!g) return <span className="ad-bekle">Sayılmadı{son ? ` · son sayım ${tarih(son)}` : ' · ilk sayım bekleniyor'}</span>
    if (!s) return <>Sayıldı {saat(g.zaman)}</>
    const f = [...s.dolu, ...s.toplam.map((x) => `toplam ${x}`)]
    return f.length ? <span className="th-eksik">{f.join(' · ')}</span> : <span className="th-tam">✓ Tutuyor · {saat(g.zaman)}</span>
  }
  const tablo = (baslik: string, a: 'dolu' | 'bos', sutun: readonly string[], isim: Record<string, string>, alan: 'tur' | 'boy') => (
    <div className="th-kay"><table className="th-tablo ad-tablo">
      <thead><tr><th>{baslik}</th>{sutun.map((c) => <th key={c} className={c === 'DAM' ? 'dam' : undefined}>{isim[c]}</th>)}<th>TÜP TOPLAM</th>{a === 'dolu' && <th className="ad-durum">SAYIM</th>}</tr></thead>
      <tbody>
        {v!.depolar.map((d) => <tr key={d.id} onClick={() => ac(d.id)}><td><button className="hk-ad">{ad(d)}</button></td>{sutun.map((c) => <td key={c} className={c === 'DAM' ? 'dam' : undefined}>{yaz(top(a, (x) => x.depo === d.id && x[alan] === c))}</td>)}<td><b>{yaz(top(a, (x) => x.depo === d.id && tup(x)))}</b></td>{a === 'dolu' && <td className="ad-durum">{durum(d)}</td>}</tr>)}
        <tr className="vurgu ad-toplam"><td>ANA DEPO TOPLAMI</td>{sutun.map((c) => <td key={c} className={c === 'DAM' ? 'dam' : undefined}>{yaz(top(a, (x) => x[alan] === c))}</td>)}<td>{yaz(top(a, tup))}</td>{a === 'dolu' && <td className="ad-durum">{v!.depolar.filter((d) => gon(d.id)).length} / {v!.depolar.length} sayıldı</td>}</tr>
      </tbody>
    </table></div>
  )
  const sd = v?.depolar.find((d) => d.id === secili), dolu = top('dolu', tup), bos = top('bos', tup)
  return (
    <main className="klasik">
      <h1 className="k-baslik">ANA DEPO KONTROL</h1>
      <div className="th-arac">
        <button className="k-btn beyaz" onClick={kasayaGit}>← Günlük Kasa</button>
        <button className="k-btn beyaz" onClick={() => oynat(-1)} aria-label="Önceki gün">‹</button>
        <input className="k-kutu" type="date" value={gun} max={bugunIst()} onChange={(e) => e.target.value && setGun(e.target.value)} aria-label="Tarih" />
        <button className="k-btn beyaz" disabled={gun >= bugunIst()} onClick={() => oynat(1)} aria-label="Sonraki gün">›</button>
        <button className="k-btn mavi" onClick={() => void yukle()}>Yenile</button>
      </div>
      <div className="th" style={{ padding: '10px 16px 24px' }}>
        {hata ? <div className="k-mesaj hata">{hata}</div> : !v ? <p>Yükleniyor…</p> : <>
          <div className="th-toplam"><b>ANA DEPO TOPLAMI</b><span>Dolu tüp: <b>{dolu.toLocaleString('tr-TR')}</b></span><span>Boş tüp: <b>{bos.toLocaleString('tr-TR')}</b></span><span>Dolu + boş: <b>{(dolu + bos).toLocaleString('tr-TR')}</b></span>
            <small>Sayılan depoda sayım, sayılmayanda son sayım ve sonrasındaki hareketlerden kalan adet görünür. Sayım girmek ya da ayrıntıya bakmak için deponun adına basın.</small></div>
          {tablo('DOLU', 'dolu', TURLER, TUR_AD, 'tur')}
          {tablo('BOŞ', 'bos', BOYLAR, BOY_AD, 'boy')}
        </>}
      </div>
      {v && sd && (
        <div className="pencere-arka"><div className="pencere hesap-al" role="dialog" aria-label={sd.ad}>
          <div className="ho-ust"><div><h2>{ad(sd)}</h2><span>{tarih(gun)}</span></div>
            {girilir && <button onClick={() => setSay((s) => !s)}>{say ? 'Tabloya dön' : gon(sd.id) ? 'Sayımı düzenle' : 'Sayımı gir'}</button>}
            <button onClick={() => { setSecili(null) }} aria-label="Kapat">✕</button></div>
          {sd.tur === 'ana' && <p className="ho-bilgi">Buraya yalnız araçların ve TIR'ların dışında kalan tüpleri yazın; araçlardakiler kendi satırında sayılıyor.</p>}
          {say ? <DepoRapor key={`${sd.id}-${gun}`} depo={sd} kisi="" plasiyer={null} gun={gun} ana gonderildi={() => { setSay(false); void yukle() }}
            beklenen={kontrol(sd.id).filter((x) => x.devir_gun).map((x) => ({ urun_id: x.urun_id, beklenen_dolu: x.olmali_dolu!, beklenen_bos: x.olmali_bos! }))} />
            : <DepoOklu satirlar={kontrol(sd.id)} standart={v.urunler.map((u) => ({ ...u, tup: true }))} geldi={!!gon(sd.id)} gun={gun} kisi="Sayılan" />}
          {gon(sd.id)?.islem_notu && <p className="ho-bilgi"><b>Sayım notu:</b> {gon(sd.id)!.islem_notu}</p>}
        </div></div>
      )}
    </main>
  )
}
