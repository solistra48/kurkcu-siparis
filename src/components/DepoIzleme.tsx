import { MERKEZ_DEPO } from '../lib/merkez'
import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { tupSira } from '../lib/tup'
import { ANA_BOYLAR, anaDolu, boyAd, type AnaDurum } from '../lib/anaDepo'
import './depoRapor.css'

// Eski "Depo Yönetim" uygulamasının iki ekranı: Depo Girişi (her depo bir satır, "Depo Gir") ve Depo İzleme (günün raporları depo depo)
type Depo = { id: number; ad: string; tur: string; ana_depo?: boolean }
type Gonderim = { depo_id: number; zaman: string; gonderen: string | null; islem_notu: string | null }
type Satir = { depo_id: number; urun_id: number; dolu: number; bos: number; dolu_sayildi: boolean; bos_sayildi: boolean; urun: { ad: string } | null }
type Bos = { boy: string; adet: number; zaman: string; kaydeden: string | null }
type Kisi = { user_id: string; rol: string; depocu: boolean; plasiyer_id: number | null }

// ac verilmezse (yalnız izleyen depocu) sayım düğmesi çıkmaz
export default function DepoIzleme({ gun, depolar, ac, anaAc, giris }: { gun: string; depolar: Depo[]; ac?: (id: number) => void; anaAc?: () => void; giris?: boolean }) {
  const [v, setV] = useState<{ g: Gonderim[]; s: Satir[]; d: AnaDurum[]; bos: Bos[]; urun: Map<number, string>; giren: Map<string, Kisi>; kisi: { id: number; ad: string; depo_id: number | null }[] } | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => {
    setBekle(true)
    const [g, s, p, k, b, d, u] = await Promise.all([
      sb.from('depo_sayim_gonderim').select('depo_id, zaman, gonderen, islem_notu').eq('gun', gun),
      sb.from('depo_sayim').select('depo_id, urun_id, dolu, bos, dolu_sayildi, bos_sayildi, urun(ad)').eq('gun', gun),
      sb.from('personel').select('user_id, rol, depocu, plasiyer_id'),
      sb.from('plasiyer').select('id, ad, depo_id').eq('aktif', true).order('id'),
      sb.from('ana_bos_sayim').select('boy, adet, zaman, kaydeden').eq('gun', gun),
      giris ? null : sb.rpc('depo_durum', { p_gun: gun }),
      giris ? null : sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
    ])
    setBekle(false)
    const e = g.error ?? s.error ?? p.error ?? k.error ?? b.error ?? d?.error ?? u?.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setHata('')
    setV({
      g: g.data as Gonderim[], s: s.data as unknown as Satir[], kisi: k.data ?? [], d: (d?.data ?? []) as AnaDurum[], bos: (b.data ?? []) as Bos[],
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
  // Ana depo araçlarıyla tek depodur: dolusu bilgisayarda teyit edilenlerin toplamı, boşu buradan yazılır. İkisi de tamamsa gönderilmiş sayılır
  const ana = depolar.filter((d) => d.ana_depo), anaTikli = ana.filter((d) => gon(d.id)).length, bosSaat = v.bos.map((x) => x.zaman).sort().pop()
  const anaTamam = ana.length > 0 && anaTikli === ana.length && !!bosSaat
  const anaAlt = <>Dolu: <b className={anaTikli === ana.length ? 'var' : 'yok'}>{anaTikli} / {ana.length} teyit edildi</b><br />Boş: <b className={bosSaat ? 'var' : 'yok'}>{bosSaat ? `Gönderildi ${saat(bosSaat)}` : 'Gönderilmedi'}</b></>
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
          {ana.length > 0 && <section className="ds-kart dy-satir"><div><h2>ANA DEPO</h2><p>{anaAlt}</p></div><button type="button" className={bosSaat ? 'ikinci' : undefined} aria-label="ANA DEPO depo gir" onClick={anaAc}>{bosSaat ? 'Düzelt' : 'Depo Gir'}</button></section>}
          {liste.map(satir)}{bosta.map(satir)}
        </div>
      </div>
    )
  }

  const anaUrun = anaDolu(v.d, new Set(ana.filter((d) => gon(d.id)).map((d) => d.id)), v.urun)
  const anaBos = ANA_BOYLAR.flatMap((b) => v.bos.filter((x) => x.boy === b))
  return (
    <div className="ds dy">
      {ust}
      <div className="dy-kartlar">
        {ana.length > 0 && <section className={`ds-kart${anaTamam ? '' : ' yok'}`}>
          <div className="dy-bas"><h2>ANA DEPO</h2><span className={anaTamam ? 'saat' : 'yok'}>{anaTamam ? saat(bosSaat!) : 'Tamamlanmadı'}</span></div>
          <div className="dy-alt dy-ana"><span>{anaAlt}</span>{anaAc && <button type="button" className="sessiz" onClick={anaAc}>{bosSaat ? 'Boşu Düzelt' : 'Boş Gir'}</button>}</div>
          {(anaUrun.length > 0 || anaBos.length > 0) && <table>
            <thead><tr><th>Ürün</th><th>Dolu</th><th>Boş</th></tr></thead>
            <tbody>
              {anaUrun.map((x) => <tr key={x.id}><td>{x.ad}</td><td>{x.dolu}</td><td /></tr>)}
              {anaBos.map((x) => <tr key={x.boy}><td>{boyAd(x.boy)} boş</td><td /><td>{x.adet}</td></tr>)}
            </tbody>
          </table>}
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
