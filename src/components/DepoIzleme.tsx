import { MERKEZ_DEPO } from '../lib/merkez'
import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { boy, tupSira } from '../lib/tup'
import './depoRapor.css'

// Eski "Depo Yönetim" uygulamasının iki ekranı: Depo Girişi (her depo bir satır, "Depo Gir") ve Depo İzleme (günün raporları depo depo)
type Depo = { id: number; ad: string; tur: string; ana_depo?: boolean }
type Gonderim = { depo_id: number; zaman: string; gonderen: string | null; islem_notu: string | null }
type Satir = { depo_id: number; urun_id: number; dolu: number; bos: number; dolu_sayildi: boolean; bos_sayildi: boolean; urun: { ad: string } | null }
type Durum = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number; sayilan_dolu: number | null; sayilan_bos: number | null }
type Kisi = { user_id: string; rol: string; depocu: boolean; plasiyer_id: number | null }

// ac verilmezse (yalnız izleyen depocu) sayım düğmesi çıkmaz
export default function DepoIzleme({ gun, depolar, ac, anaAc, giris }: { gun: string; depolar: Depo[]; ac?: (id: number) => void; anaAc?: () => void; giris?: boolean }) {
  const [v, setV] = useState<{ g: Gonderim[]; s: Satir[]; d: Durum[]; urun: Map<number, string>; giren: Map<string, Kisi>; kisi: { id: number; ad: string; depo_id: number | null }[] } | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => {
    setBekle(true)
    const [g, s, p, k, d, u] = await Promise.all([
      sb.from('depo_sayim_gonderim').select('depo_id, zaman, gonderen, islem_notu').eq('gun', gun),
      sb.from('depo_sayim').select('depo_id, urun_id, dolu, bos, dolu_sayildi, bos_sayildi, urun(ad)').eq('gun', gun),
      sb.from('personel').select('user_id, rol, depocu, plasiyer_id'),
      sb.from('plasiyer').select('id, ad, depo_id').eq('aktif', true).order('id'),
      giris ? null : sb.rpc('depo_durum', { p_gun: gun }),
      giris ? null : sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
    ])
    setBekle(false)
    const e = g.error ?? s.error ?? p.error ?? k.error ?? d?.error ?? u?.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setHata('')
    setV({
      g: g.data as Gonderim[], s: s.data as unknown as Satir[], kisi: k.data ?? [], d: (d?.data ?? []) as Durum[],
      urun: new Map((u?.data ?? []).map((x) => [x.id as number, x.ad as string])), giren: new Map(((p.data ?? []) as Kisi[]).map((x) => [x.user_id, x])),
    })
  }, [gun, giris])
  useEffect(() => { void yukle() }, [yukle])

  if (!v) return <p className="soluk">{hata || 'Yükleniyor…'}</p>
  const gon = (id: number) => v.g.find((x) => x.depo_id === id)
  const beklenir = (d: Depo) => v.kisi.some((k) => k.depo_id === d.id)
  const kisiler = (d: Depo) => v.kisi.filter((k) => k.depo_id === d.id && d.id !== MERKEZ_DEPO).map((k) => k.ad).join(', ')
  // Başkasının girdiği sayım belli olsun
  const kimGirdi = (d: Depo, g?: Gonderim) => {
    const k = g?.gonderen ? v.giren.get(g.gonderen) : undefined
    if (!k) return ''
    return k.rol !== 'plasiyer' ? 'yönetici girdi' : k.depocu && v.kisi.find((x) => x.id === k.plasiyer_id)?.depo_id !== d.id ? 'depocu girdi' : ''
  }
  // Ana depo araçlarıyla tek depodur: ANA DEPO sayımı gelince gönderilmiş sayılır. Araçlar bilgisayarda tiklenir, burada yalnız sayısı yazar
  const ana = depolar.filter((d) => d.ana_depo), anaD = ana.find((d) => d.tur === 'ana'), anaG = anaD && gon(anaD.id), anaTamam = !!anaG
  const arac = ana.filter((d) => d !== anaD), anaAlt = `Araçlar ${arac.filter((d) => gon(d.id)).length} / ${arac.length} kontrol edildi`
  const digerleri = depolar.filter((d) => !d.ana_depo).sort((a, b) => a.id - b.id)
  const liste = digerleri.filter((d) => beklenir(d) || gon(d.id)), bosta = digerleri.filter((d) => !liste.includes(d))
  const giden = liste.filter((d) => gon(d.id)).length + Number(anaTamam), hepsi = liste.length + Number(ana.length > 0)
  const ust = <>
    <div className="dy-ozet"><b>{giden} / {hepsi} depo gönderildi · {tarih(gun)}</b><button type="button" className="sessiz" disabled={bekle} onClick={() => void yukle()}>↻ Yenile</button></div>
    {hata && <div className="ds-durum hata">{hata}</div>}
  </>

  if (giris) {
    const satir = (d: Depo) => {
      const g = gon(d.id)
      return (
        <section key={d.id} className="ds-kart dy-satir">
          <div><h2>{d.ad}</h2><p>{kisiler(d) || d.ad} · {g ? <b className="var">Gönderildi {saat(g.zaman)}</b> : beklenir(d) ? <b className="yok">Gönderilmedi</b> : 'Plasiyeri yok'}{kimGirdi(d, g) && ` · ${kimGirdi(d, g)}`}</p></div>
          <button type="button" className={g ? 'ikinci' : undefined} aria-label={`${d.ad} ${g ? 'düzelt' : 'depo gir'}`} onClick={() => ac?.(d.id)}>{g ? 'Düzelt' : 'Depo Gir'}</button>
        </section>
      )
    }
    return (
      <div className="ds dy">
        {ust}
        <div className="dy-kartlar">
          {ana.length > 0 && <section className="ds-kart dy-satir"><div><h2>ANA DEPO</h2><p><b className={anaTamam ? 'var' : 'yok'}>{anaG ? `Gönderildi ${saat(anaG.zaman)}` : 'Gönderilmedi'}</b>{anaD && kimGirdi(anaD, anaG) && ` · ${kimGirdi(anaD, anaG)}`}<br />{anaAlt}</p></div><button type="button" className={anaTamam ? 'ikinci' : undefined} aria-label="ANA DEPO depo gir" onClick={anaAc}>{anaTamam ? 'Düzelt' : 'Depo Gir'}</button></section>}
          {liste.map(satir)}{bosta.map(satir)}
        </div>
      </div>
    )
  }

  const anaIds = new Set(ana.map((d) => d.id)), anaSatir = v.d.filter((x) => anaIds.has(x.depo_id) && v.urun.has(x.urun_id))
  const topla = (f: (x: Durum) => boolean, k: 'dolu' | 'bos') => anaSatir.filter(f).reduce((t, x) => t + (x[`sayilan_${k}`] ?? (x.devir_gun ? x[`beklenen_${k}`] : Math.max(0, x[`beklenen_${k}`]))), 0)
  const anaUrun = [...v.urun].sort((a, b) => tupSira(a[1]) - tupSira(b[1])).map(([id, ad]) => ({ id, ad, dolu: topla((x) => x.urun_id === id, 'dolu') })).filter((x) => x.dolu)
  const anaBos = ['2', '12', '24', '45', 'DAM'].map((b) => ({ b, n: topla((x) => boy(v.urun.get(x.urun_id)!) === b, 'bos') })).filter((x) => x.n)
  return (
    <div className="ds dy">
      {ust}
      <div className="dy-kartlar">
        {ana.length > 0 && <section className={`ds-kart${anaTamam ? '' : ' yok'}`}>
          <div className="dy-bas"><h2>ANA DEPO</h2><span className={anaTamam ? 'saat' : 'yok'}>{anaG ? saat(anaG.zaman) : 'Gönderilmedi'}</span></div>
          <div className="dy-alt"><span>{anaAlt}</span>{anaAc && <button type="button" className="sessiz" onClick={anaAc}>{anaTamam ? 'Düzelt' : 'Sayım Gir'}</button>}</div>
          {(anaUrun.length > 0 || anaBos.length > 0) && <table>
            <thead><tr><th>Ürün</th><th>Dolu</th><th>Boş</th></tr></thead>
            <tbody>
              {anaUrun.map((x) => <tr key={x.id}><td>{x.ad}</td><td>{x.dolu}</td><td /></tr>)}
              {anaBos.map((x) => <tr key={x.b}><td>{x.b === 'DAM' ? 'Damacana' : `${x.b} KG`} boş toplamı</td><td /><td>{x.n}</td></tr>)}
            </tbody>
          </table>}
          {anaG?.islem_notu && <p className="dy-not">Not: {anaG.islem_notu}</p>}
        </section>}
        {liste.map((d) => {
          const g = gon(d.id), kim = kimGirdi(d, g)
          const satir = v.s.filter((x) => x.depo_id === d.id).sort((a, b) => tupSira(a.urun?.ad ?? '') - tupSira(b.urun?.ad ?? '') || a.urun_id - b.urun_id)
          return (
            <section key={d.id} className={`ds-kart${g ? '' : ' yok'}`}>
              <div className="dy-bas"><h2>{d.ad}</h2>{g ? <span className="saat">{saat(g.zaman)}</span> : <span className="yok">Gönderilmedi</span>}</div>
              <div className="dy-alt"><span>{kisiler(d) || d.ad}</span>{kim && <em>{kim}</em>}{ac && <button type="button" className="sessiz" onClick={() => ac(d.id)}>{g ? 'Düzelt' : 'Sayım Gir'}</button>}</div>
              {g && <table>
                <thead><tr><th>Ürün</th><th>Dolu</th><th>Boş</th></tr></thead>
                <tbody>{satir.map((x) => (
                  <tr key={x.urun_id}><td>{x.urun?.ad}</td><td>{x.dolu_sayildi ? x.dolu : '—'}</td><td>{x.bos_sayildi ? x.bos : '—'}</td></tr>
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
