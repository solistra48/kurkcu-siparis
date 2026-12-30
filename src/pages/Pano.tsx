import { AVANS_NOTU } from '../lib/avans'
import { bankaBos, bankaUyar } from '../lib/bankaUyari'
import { EmanetBirak } from '../components/Emanet'
import MasrafOnayKutusu from '../components/MasrafOnayKutusu'
import PlasiyereMesaj from '../components/PlasiyereMesaj'
import ParaTesti from '../components/ParaTesti'
import Tel from '../components/Tel'
import { birlestir, siparisIzle, type Olay } from '../lib/canli'
import { molada, useMolalar } from '../lib/mola'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { depozitDagit, depozitMi } from '../lib/depozit'
import { odemeDurumu } from '../lib/teslimKural'
import { sayiOku, tl, saat, beklemeBasi, bugunMu, dakikaGecti, sureYaz, tarih, bekleRengi, hataMetni, buyuk } from '../lib/format'
import { ARIZA_RENK } from '../components/ArizaPencere'
import { GECIKME_DK, siparisUyarilari, useUyariSesi, useBildirimIzni, bildirimDestekli, UYGULAMA } from '../lib/bildirim'

type TupSatir = { id: number; ad: string; adet: number; fiyat: number; depozitli: number; emanet: number; arizali: number }
export type S = { id: number; fis_no: number; durum: 'yeni' | 'teslim' | 'iptal'; odeme_durumu: string; belge_tipi: string; olusturuldu: string; teslim_zamani: string | null; ileri_tarih: string | null; notlar: string | null; plasiyer_id: number | null; plasiyer: string | null; musteri_id?: number; musteri: string; cari_verilir: boolean; odeme_yontemi: string | null; avans?: boolean; adres: string | null; tarif: string | null; semt: string | null; mahalle?: string | null; urunler: string | null; tutar: number; tekrar_arama?: number; son_arama?: string | null; tip?: string; cozum?: string | null; depo_ad?: string | null; baska_depo?: boolean }
type Perf = { plasiyer_id: number; teslim_sayisi: number; ort_dk: number | null; en_uzun_dk: number | null; gec_45: number }
type P = { id: number; ad: string; telefon?: string | null; depo?: { id: number; ad?: string }[] }
// Stok, siparişin deposundan düşer: plasiyer değişince depo da yeni plasiyerin deposu olur
const plasiyerDegis = (l: P[], id: number | null) => ({ plasiyer_id: id, depo_id: l.find((p) => p.id === id)?.depo?.map((d) => d.id).sort((a, b) => a - b)[0] ?? null })

const odemeEtiket = (s: S) => s.odeme_durumu === 'cari' ? ['Cari', 'mavi'] : s.odeme_durumu === 'tahsil_edildi' ? ['Ödendi', 'yesil'] : !s.cari_verilir ? ['Peşin Zorunlu', 'kirmizi'] : ['Tahsil Edilecek', '']

// Mahallesi yazılmamış adres semtiyle sayılır
const mahalleSay = (l: S[]) => {
  const m = new Map<string, { ad: string; adet: number; bekleyen: number }>()
  for (const s of l) {
    const ad = buyuk(s.mahalle || s.semt || 'Mahalle Yok'), x = m.get(ad) ?? { ad, adet: 0, bekleyen: 0 }
    x.adet++; if (s.durum !== 'teslim') x.bekleyen++
    m.set(ad, x)
  }
  return [...m.values()].sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, 'tr'))
}

export default function Pano() {
  const [liste, setListe] = useState<S[]>([])
  const [yuklendi, setYuklendi] = useState(false)
  const [plasiyerler, setPlasiyerler] = useState<P[]>([])
  const [sekme, setSekme] = useState<'bekleyen' | 'teslim' | 'tumu'>('bekleyen')
  const [hata, setHata] = useState('')
  const [tik, setSaat] = useState(0)
  const [perf, setPerf] = useState<Record<number, Perf>>({})
  const izin = useBildirimIzni()
  const { liste: molalar } = useMolalar()
  const [teslimEdilen, setTeslimEdilen] = useState<S | null>(null)
  const [birak, setBirak] = useState<S | null>(null)
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])

  const yukle = useCallback(async (olaylar: Olay[] | null = null) => {
    const s = sb.from('bugunku_siparisler').select('*')
    const { data, error } = await (olaylar ? s.in('id', olaylar.map((o) => o.id)) : s.order('olusturuldu', { ascending: false }))
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setListe((l) => (olaylar ? birlestir(l, olaylar, (data ?? []) as S[], (a, b) => b.olusturuldu.localeCompare(a.olusturuldu)) : (data ?? []) as S[])); setYuklendi(true)
    const g = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
    const pf = await sb.rpc('plasiyer_performans', { p_bas: g, p_bit: g })
    setPerf(Object.fromEntries(((pf.data ?? []) as Perf[]).map((x) => [x.plasiyer_id, x])))
  }, [])

  useEffect(() => {
    yukle()
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
    sb.from('plasiyer').select('id, ad, telefon, depo:kendi_depo(id, ad)').eq('aktif', true).neq('tur', 'tahsilatci').order('id').then(({ data }) => setPlasiyerler((data ?? []) as unknown as P[]))
    const birak = siparisIzle({ yenile: yukle, gizliyken: true }) // sekme arkadayken de gecikme ve tekrar arama sesi çıksın
    const t = setInterval(() => setSaat((x) => x + 1), 30000)
    return () => { birak(); clearInterval(t) }
  }, [yukle])

  const guncelle = async (id: number, alanlar: Record<string, unknown>) => {
    const { error } = await sb.from('siparis').update(alanlar).eq('id', id)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else yukle([{ id, plasiyer: null, silindi: false }])
  }

  const geriAl = async (id: number) => {
    const { error } = await sb.rpc('siparis_teslim_geri_al', { p_siparis: id })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else yukle([{ id, plasiyer: null, silindi: false }])
  }

  const aktif = liste.filter((s) => s.durum !== 'iptal')
  const bekleyen = aktif.filter((s) => s.durum !== 'teslim')
  const teslim = aktif.filter((s) => s.durum === 'teslim')
  const ortSure = useMemo(() => {
    const t = teslim.filter((s) => s.teslim_zamani && bugunMu(beklemeBasi(s))).map((s) => (new Date(s.teslim_zamani!).getTime() - new Date(beklemeBasi(s)).getTime()) / 60000)
    return t.length ? Math.round(t.reduce((a, b) => a + b, 0) / t.length) : null
  }, [teslim])
  const ozet = plasiyerler.map((p) => {
    const b = bekleyen.filter((s) => s.plasiyer_id === p.id), t = teslim.filter((s) => s.plasiyer_id === p.id)
    return { p, b: b.length, t: t.length, mahalleler: mahalleSay([...b, ...t]), tutar: [...b, ...t].reduce((x, s) => x + Number(s.tutar), 0) }
  }).filter((x) => x.b + x.t > 0)
  const atanmamis = bekleyen.filter((s) => !s.plasiyer_id)
  const uyarilar = useMemo(() => (yuklendi ? siparisUyarilari(liste) : null), [liste, tik, yuklendi]) // eslint-disable-line react-hooks/exhaustive-deps
  useUyariSesi(uyarilar)
  const geciken = (uyarilar ?? []).filter((u) => u.anahtar.startsWith('gec-')).length
  const eski = bekleyen.filter((s) => !bugunMu(beklemeBasi(s))).length
  const arayan = bekleyen.filter((s) => s.tekrar_arama)

  return (
    <main className="sayfa">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8 }}>
        <div><h1 style={{ fontSize: 24 }}>Bugünkü Siparişler</h1><span className="soluk kucuk">Canlı · yeni sipariş gelince kendiliğinden yenilenir</span></div>
        <button className="dugme" onClick={() => yukle()}>Yenile</button>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <ParaTesti yalnizHata />
      <MasrafOnayKutusu />
      {(geciken > 0 || arayan.length > 0) && (
        <div className="uyari kirmizi" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {geciken > 0 && <b>{geciken} sipariş {GECIKME_DK} dakikayı geçti.</b>}
          {arayan.length > 0 && <b>Tekrar arayan: {arayan.map((s) => `${s.musteri} (${s.plasiyer ?? 'plasiyer yok'})`).join(', ')}</b>}
        </div>
      )}
      {(() => {
        const l = (molalar ?? []).filter(molada)
        return l.length > 0 && <div className="uyari" style={{ background: 'var(--turuncu-acik)', color: 'var(--turuncu-yazi)', fontWeight: 600 }}>🍽 Yemek molasında: {l.map((m) => `${plasiyerler.find((p) => p.id === m.plasiyer_id)?.ad ?? ''} (${saat(m.bitis)}'e kadar)`).join(', ')}</div>
      })()}
      {bildirimDestekli() && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {(izin.kapali || izin.izin === 'default') && <button className="dugme" onClick={izin.iste}>Bildirimleri Aç (Başka Pencerede Olsanız da Uyarı Gelsin)</button>}
        {izin.kapali ? <span className="soluk kucuk">Bildirimler ve sesler bu bilgisayarda kapalı</span>
          : !UYGULAMA && <button className="dugme" onClick={izin.kapat}>Bildirimleri Kapat</button>}
      </div>}
      <PlasiyereMesaj />

      <div className="ozet">
        <div className="kart"><span className="soluk kucuk">Toplam Sipariş</span><b>{aktif.length}</b><span className="soluk kucuk">{tl(aktif.reduce((x, s) => x + Number(s.tutar), 0))}</span></div>
        <div className="kart" style={{ borderTop: '4px solid var(--turuncu)' }}><span className="soluk kucuk">Bekleyen</span><b>{bekleyen.length}</b><span className="kucuk" style={{ color: 'var(--kirmizi)' }}>{geciken} tanesi {GECIKME_DK} dk üstü{eski > 0 ? ` · ${eski} tanesi önceki günlerden` : ''}</span></div>
        <div className="kart" style={{ borderTop: '4px solid var(--yesil)' }}><span className="soluk kucuk">Teslim Edilen</span><b>{teslim.length}</b><span className="soluk kucuk">{tl(teslim.reduce((x, s) => x + Number(s.tutar), 0))}</span></div>
        <div className="kart"><span className="soluk kucuk">İptal Edilen</span><b>{liste.filter((x) => x.durum === 'iptal').length}</b></div>
        <div className="kart"><span className="soluk kucuk">Ortalama Teslim</span><b>{ortSure != null ? `${ortSure} dk` : '—'}</b></div>
      </div>

      {ozet.length > 0 && (
        <div className="kart" style={{ overflowX: 'auto' }}>
          <h2 style={{ fontSize: 16 }}>Plasiyerlere Göre</h2>
          <table className="liste">
            <thead><tr><th>Plasiyer</th><th>Mahalleler</th><th className="sag">Bekleyen</th><th className="sag">Teslim</th><th className="sag">Ort. süre</th><th className="sag">En uzun</th><th className="sag">{GECIKME_DK} dk üstü</th><th className="sag">Tutar</th></tr></thead>
            <tbody>{ozet.map((x) => (
              <tr key={x.p.id}><td><b>{buyuk(x.p.ad)}</b> <span className="soluk">· {x.p.depo?.[0]?.ad}</span></td>
                <td><div className="etiketler">{x.mahalleler.map((m) => <span key={m.ad} className={`etiket ${m.bekleyen ? 'turuncu' : ''}`} style={{ whiteSpace: 'nowrap' }}>{m.ad} <b style={{ fontSize: 14 }}>{m.adet}</b>{m.bekleyen > 0 && ` · ${m.bekleyen} bekliyor`}</span>)}</div></td>
                <td className="sag" style={{ color: 'var(--turuncu)', fontWeight: 700 }}>{x.b}</td><td className="sag" style={{ color: 'var(--yesil)', fontWeight: 700 }}>{x.t}</td>
                <td className="sag">{perf[x.p.id]?.ort_dk != null ? `${perf[x.p.id].ort_dk} dk` : '—'}</td><td className="sag">{perf[x.p.id]?.en_uzun_dk != null ? `${perf[x.p.id].en_uzun_dk} dk` : '—'}</td>
                <td className="sag" style={{ color: perf[x.p.id]?.gec_45 ? 'var(--kirmizi)' : undefined, fontWeight: 700 }}>{perf[x.p.id]?.gec_45 ?? 0}</td><td className="sag">{tl(x.tutar)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <div className="secim" style={{ maxWidth: 520 }}>
        <button className={sekme === 'bekleyen' ? 'acik' : ''} onClick={() => setSekme('bekleyen')}>Bekleyen ({bekleyen.length})</button>
        <button className={sekme === 'teslim' ? 'acik' : ''} onClick={() => setSekme('teslim')}>Teslim Edilen ({teslim.length})</button>
        <button className={sekme === 'tumu' ? 'acik' : ''} onClick={() => setSekme('tumu')}>Tümü ({aktif.length})</button>
      </div>

      {sekme !== 'teslim' && (
        <div className="pano-kolonlar">
          {[...(atanmamis.length ? [{ id: 0, ad: 'Plasiyer atanmamış' } as P] : []), ...plasiyerler].map((p) => {
            const kartlar = bekleyen.filter((s) => (s.plasiyer_id ?? 0) === p.id)
            if (!kartlar.length && sekme === 'bekleyen') return null
            return (
              <div key={p.id} className="pano-kolon">
                <div style={{ padding: '4px 4px 2px' }}><div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{buyuk(p.ad)}</b><span className="kucuk">{kartlar.length}</span></div><span className="soluk kucuk">{p.depo?.[0]?.ad}{p.telefon && <>{p.depo?.[0] ? ' · ' : ''}<Tel no={p.telefon} /></>}</span></div>
                {kartlar.map((s) => <Kart key={s.id} s={s} plasiyerler={plasiyerler} guncelle={guncelle} teslim={() => setTeslimEdilen(s)} />)}
              </div>
            )
          })}
          {bekleyen.length === 0 && <p className="soluk">Bekleyen sipariş yok.</p>}
        </div>
      )}

      {sekme !== 'bekleyen' && (
        <div className="kart" style={{ overflowX: 'auto' }}>
          <table className="liste">
            <thead><tr><th>Teslim</th><th>Müşteri</th><th>Plasiyer</th><th>Ürünler</th><th className="sag">Tutar</th><th>Ödeme</th><th className="sag">Süre</th><th></th></tr></thead>
            <tbody>{teslim.map((s) => {
              const dk = s.teslim_zamani ? Math.round((new Date(s.teslim_zamani).getTime() - new Date(beklemeBasi(s)).getTime()) / 60000) : null
              const [et, renk] = odemeEtiket(s)
              return <tr key={s.id}><td>{saat(s.teslim_zamani)}</td><td><b>{s.musteri}</b></td><td>{buyuk(s.plasiyer)}</td><td>{s.tip === 'ariza' ? <span style={{ color: ARIZA_RENK }}><b>ARIZA</b> · {s.cozum}</span> : s.urunler}</td><td className="sag">{s.tip === 'ariza' ? '' : tl(s.tutar)}</td>
                <td><span className={`etiket ${renk}`}>{et}</span></td><td className="sag" style={{ color: dk != null ? bekleRengi(dk) : undefined, fontWeight: 600 }}>{dk != null ? sureYaz(dk) : ''}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {/TÜP|DAMACANA/.test(s.urunler ?? '') && <><button className="dugme" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => setBirak(s)}>Emanet Kaldı</button>{' '}</>}
                  <button className="dugme" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => confirm(`${s.musteri} siparişi tekrar bekleyenlere alınsın mı?`) && geriAl(s.id)}>Teslimi Geri Al</button>{' '}
                  <button className="dugme" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--kirmizi)' }} onClick={() => confirm(`${s.musteri} siparişi (fiş ${s.fis_no}, ${tl(s.tutar)}) teslim edilmiş. Yine de iptal edilsin mi?\n\nÜrünler depoya döner, teslimde alınan ödeme (onaylanmış olsa da) silinir.`) && guncelle(s.id, { durum: 'iptal' })}>İptal</button>
                </td></tr>
            })}</tbody>
          </table>
          {teslim.length === 0 && <p className="soluk" style={{ margin: 0 }}>Bugün teslim edilen sipariş yok.</p>}
        </div>
      )}
      {birak && <EmanetBirak siparis={birak.id} ad={birak.musteri} kapat={() => setBirak(null)} bitti={() => setBirak(null)} />}
      {teslimEdilen && <TeslimPencere indirimli s={teslimEdilen} poslar={poslar} kapat={() => setTeslimEdilen(null)} bitti={() => { setTeslimEdilen(null); yukle() }} />}
    </main>
  )
}

type Odeme = { yontem: 'nakit' | 'kart' | 'havale' | 'indirim'; tutar: string; pos: string; elle: boolean }
const ODEME_AD = { nakit: 'Nakit', kart: 'Kart', havale: 'Banka', indirim: 'İndirim' } as const
const bankaIster = (y: Odeme['yontem']) => y === 'kart' || y === 'havale'

export function TeslimPencere({ s, poslar, kapat, bitti, indirimli }: { indirimli?: boolean; s: S; poslar: { id: number; ad: string }[]; kapat: () => void; bitti: () => void }) {
  const onceOdendi = s.odeme_durumu === 'tahsil_edildi'
  // 'para': ödeme alındı (tek ya da parçalı), 'cari': borca yazılır, 'odendi': önceden ödenmiş
  const [tur, setTur] = useState<'para' | 'cari' | 'odendi'>(onceOdendi ? 'odendi' : s.odeme_durumu === 'cari' && s.cari_verilir ? 'cari' : 'para')
  const para = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
  const [bakiye, setBakiye] = useState<number | null>(null)
  useEffect(() => { if (s.musteri_id) sb.rpc('musteri_bakiye', { p_musteri: s.musteri_id }).then(({ data, error }) => { if (!error && data != null) setBakiye(Number(data)) }) }, [s.musteri_id])
  const tekBanka = poslar.length === 1 ? String(poslar[0].id) : ''
  const [odemeler, setOdemeler] = useState<Odeme[]>([{ yontem: (s.odeme_yontemi as Odeme['yontem']) ?? 'nakit', tutar: para(Number(s.tutar)), pos: tekBanka, elle: false }])
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [tupler, setTupler] = useState<TupSatir[]>([])
  const degisim = Math.round(tupler.reduce((t, x) => t + x.arizali * x.fiyat, 0) * 100) / 100 // arızalı birebir değişir, parası alınmaz
  const tutar = Math.round((Number(s.tutar) - degisim) * 100) / 100
  useEffect(() => { setOdemeler((l) => (l.length === 1 && !l[0].elle ? [{ ...l[0], tutar: para(tutar) }] : l)) }, [tutar])
  useEffect(() => {
    sb.from('siparis_satir').select('id, adet, birim_fiyat, urun:urun_id(ad, bos_doner)').eq('siparis_id', s.id).then(({ data }) => {
      const r = (data ?? []) as unknown as { id: number; adet: number; birim_fiyat: number; urun: { ad: string; bos_doner: boolean } | null }[]
      const t = r.filter((x) => x.urun?.bos_doner).map((x) => ({ id: x.id, ad: x.urun!.ad, adet: Number(x.adet), fiyat: Math.max(0, Number(x.birim_fiyat)) }))
      const pay = depozitDagit(t, r.filter((x) => x.urun && !x.urun.bos_doner && depozitMi(x.urun.ad)).map((x) => ({ ad: x.urun!.ad, adet: Number(x.adet) })))
      setTupler(t.map((x) => ({ ...x, depozitli: pay[x.id] ?? 0, emanet: 0, arizali: 0 })))
    })
  }, [s.id])
  const tupHatali = tupler.some((t) => t.adet - t.depozitli - t.emanet - t.arizali < 0)
  const alinan = Math.round(odemeler.reduce((t, o) => t + (sayiOku(o.tutar) ?? 0), 0) * 100) / 100
  const kalan = Math.round((tutar - alinan) * 100) / 100
  const indirim = odemeler.reduce((t, o) => t + (o.yontem === 'indirim' ? sayiOku(o.tutar) ?? 0 : 0), 0) // yalnız merkez yapar; plasiyerin telefonunda yoktur
  const durum = odemeDurumu(tutar, alinan, s.cari_verilir, s.musteri, bakiye == null ? null : bakiye - degisim)
  // Bir ödemenin tutarı yazılınca, elle dokunulmamış son ödeme kalanı kendiliğinden alır
  const dagit = (l: Odeme[], degisen: number) => {
    const bos = l.map((_, i) => i).filter((i) => i !== degisen && !l[i].elle).pop()
    if (l.length < 2 || bos === undefined) return l
    const diger = l.reduce((t, o, i) => (i === bos ? t : t + (sayiOku(o.tutar) ?? 0)), 0)
    return l.map((o, i) => (i === bos ? { ...o, tutar: tutar - diger > 0 ? para(tutar - diger) : '' } : o))
  }
  const yaz = (i: number, a: Partial<Odeme>) => { setHata(''); setOdemeler((l) => { const y = l.map((o, j) => (j === i ? { ...o, ...a, elle: a.tutar !== undefined || o.elle } : o)); return a.tutar !== undefined ? dagit(y, i) : y }) }
  const tekSec = (y: Odeme['yontem']) => { setTur('para'); setHata(''); setOdemeler((l) => l.length === 1 ? [{ ...l[0], yontem: y }] : l) }
  const parcaEkle = () => { setTur('para'); setOdemeler((l) => [...l.map((o) => (l.length === 1 ? { ...o, elle: alinan < tutar } : o)), { yontem: l.some((o) => o.yontem === 'kart') ? (l.some((o) => o.yontem === 'nakit') ? 'havale' : 'nakit') : 'kart', tutar: kalan > 0 ? para(kalan) : '', pos: tekBanka, elle: false }]) }
  const parcaSil = (i: number) => setOdemeler((l) => { const y = l.filter((_, j) => j !== i); return y.length === 1 ? [{ ...y[0], yontem: y[0].yontem === 'indirim' ? 'nakit' : y[0].yontem, tutar: para(tutar), elle: false }] : dagit(y, -1) })

  const [iadeCari, setIadeCari] = useState(s.odeme_durumu === 'cari' || s.odeme_durumu === 'tahsil_edildi')
  const parasiz = tutar <= 0 // depozito iadesi satış kadar ya da daha fazla
  const onayla = async () => {
    setHata('')
    if (tur === 'para' && !parasiz) {
      if (odemeler.some((o) => !((sayiOku(o.tutar) ?? 0) > 0))) return setHata('Her ödemeye tutar yazın. Kullanmadığınız satırı ✕ ile silin.')
      if (odemeler.every((o) => o.yontem === 'indirim')) return setHata('Yalnız indirimle kapatılamaz, alınan ödemeyi de yazın.')
      if (odemeler.some((o) => bankaIster(o.yontem) && !o.pos)) return bankaUyar(() => setHata('Kart ve banka için hangi banka olduğunu seçin.'))
      if (durum.engel) return setHata(durum.engel)
      if (durum.uyari && !confirm(`DİKKAT: ${durum.uyari}\n\nTeslim onaylansın mı?`)) return
    }
    setBekle(true)
    const p_satirlar = tupler.map((x) => ({ satir_id: x.id, bos: x.adet - x.depozitli - x.emanet - x.arizali, depozitli: x.depozitli, emanet: x.emanet, arizali: x.arizali }))
    const { error } = tur === 'para' && !parasiz
      ? await sb.rpc('siparis_teslim_parcali', { p_siparis: s.id, p_odemeler: odemeler.map((o) => ({ yontem: o.yontem, tutar: sayiOku(o.tutar), pos_id: bankaIster(o.yontem) ? o.pos : '' })), p_satirlar })
      : await sb.rpc('siparis_teslim', { p_siparis: s.id, p_yontem: !parasiz ? tur : tutar === 0 ? 'odendi' : iadeCari ? 'cari' : 'nakit', p_tutar: null, p_pos: null, p_satirlar })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  const tekli = odemeler.length === 1
  const sec = (v: Odeme['yontem'], etiket: string) => <button className={tur === 'para' && odemeler[0].yontem === v ? 'acik' : ''} onClick={() => tekSec(v)}>{etiket}</button>
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Teslim">
        <h2 style={{ fontSize: 18 }}>Teslim · {s.musteri}</h2>
        <span className="soluk">{s.urunler}</span>
        <div className="toplam"><span>Tutar</span><b>{tl(tutar)}</b></div>
        {s.avans && !parasiz && <div className="uyari turuncu" role="alert">⚠ {AVANS_NOTU}</div>}
        {tekli && !parasiz && <div className="secim">
          {sec('nakit', 'Nakit')}{sec('kart', 'Kart')}{sec('havale', 'Banka')}
          <button className={tur === 'cari' ? 'acik' : ''} disabled={!s.cari_verilir} onClick={() => setTur('cari')}>Cari</button>
          {onceOdendi && <button className={tur === 'odendi' ? 'acik' : ''} onClick={() => setTur('odendi')}>Önceden Ödendi</button>}
        </div>}
        {parasiz && tutar < 0 && <div className="secim"><button className={iadeCari ? '' : 'acik'} onClick={() => setIadeCari(false)}>Nakit Verildi</button><button className={iadeCari ? 'acik' : ''} onClick={() => setIadeCari(true)}>Hesabına Yaz</button></div>}
        {parasiz && <div className="uyari yesil">{tutar === 0 ? 'Alınacak para yok.' : iadeCari ? `${tl(-tutar)} müşterinin hesabına alacak yazılacak.` : `Müşteriye ${tl(-tutar)} nakit verildi. DEPOZİT İADE masrafına yazılır, plasiyerin vereceği nakitten düşer.`}</div>}
        {!s.cari_verilir && !parasiz && <span className="kucuk" style={{ color: 'var(--kirmizi-yazi)' }}>Cari verilmez: ödeme alınmadan teslim kapatılamaz.</span>}
        {tur === 'para' && !parasiz && <>
          {odemeler.map((o, i) => (
            <div key={i} className={tekli ? 'odeme-satir' : 'odeme-satir cok'}>
              {!tekli && <div className="secim">
                {(['nakit', 'kart', 'havale', ...(indirimli ? ['indirim' as const] : [])] as const).map((y) => <button key={y} className={o.yontem === y ? 'acik' : ''} aria-label={`${i + 1}. ödeme ${ODEME_AD[y]}`} onClick={() => yaz(i, { yontem: y })}>{ODEME_AD[y]}</button>)}
                <button className="odeme-sil" aria-label={`${i + 1}. ödemeyi sil`} onClick={() => parcaSil(i)}>✕</button>
              </div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <label className="alan" style={{ flex: 1 }}>{tekli ? 'ALINAN TUTAR' : `${ODEME_AD[o.yontem]} TUTARI`}<input className="giris-kutu" inputMode="decimal" value={o.tutar} aria-label={`${i + 1}. ödeme tutarı`} onFocus={(e) => e.target.select()} onChange={(e) => yaz(i, { tutar: e.target.value })} /></label>
                {bankaIster(o.yontem) && <label className="alan" style={{ flex: 1 }}>Hangi banka?<select className="giris-kutu" {...bankaBos(o.pos)} value={o.pos} aria-label={`${i + 1}. ödeme bankası`} onChange={(e) => yaz(i, { pos: e.target.value })}><option value="">Banka Seçin</option>{poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>}
              </div>
            </div>
          ))}
          <button className="dugme" style={{ alignSelf: 'flex-start' }} disabled={odemeler.length >= 4} onClick={parcaEkle}>{tekli ? (indirimli ? '+ Parçalı Ödeme ya da İndirim' : '+ Parçalı Ödeme') : '+ Ödeme Ekle'}</button>
          {(!tekli || kalan !== 0) && <div className={`odeme-ozet ${kalan > 0 ? 'eksik' : ''}`}><span>Alınan <b>{tl(alinan - indirim)}</b>{indirim > 0 && <> · İndirim <b>{tl(indirim)}</b></>}</span><b>{kalan > 0 ? `Eksik: ${tl(kalan)}` : kalan < 0 ? `Fazla: ${tl(-kalan)}` : '✓ Tamam'}</b></div>}
          {(durum.engel || durum.uyari) && <div className={`uyari ${durum.engel ? 'kirmizi' : 'turuncu'}`}>⚠ {durum.engel || durum.uyari}</div>}
        </>}
        {tupler.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <b style={{ fontSize: 13 }}>Tüpler · müşteriden ne alındı?</b>
            <table className="tup-tablo">
              <thead><tr><th>Ürün</th><th>Boş alındı</th><th>Depozitli</th><th>Emanet</th><th>Arızalı</th></tr></thead>
              <tbody>{tupler.map((x, i) => {
                const bos = x.adet - x.depozitli - x.emanet - x.arizali
                const yaz = (k: 'depozitli' | 'emanet' | 'arizali') => (
                  <td><input className="giris-kutu" inputMode="numeric" aria-label={`${x.ad} ${k}`} value={x[k] || ''} placeholder="0"
                    onChange={(e) => { const v = Math.max(0, parseInt(e.target.value) || 0); setTupler((l) => l.map((y, j) => (j === i ? { ...y, [k]: v } : y))) }} /></td>
                )
                return <tr key={x.id}><td>{x.adet} × {x.ad}</td><td><b style={{ color: bos < 0 ? 'var(--kirmizi)' : undefined }}>{bos}</b></td>{yaz('depozitli')}{yaz('emanet')}{yaz('arizali')}</tr>
              })}</tbody>
            </table>
            <span className="soluk kucuk">Hepsi boş alındıysa dokunmayın. Arızalı: arızalı tüp birebir değiştirildi, parası alınmaz.</span>
            {degisim > 0 && <div className="uyari yesil">Arızalı değişim ücretsiz: {tl(degisim)} düşüldü.{onceOdendi ? ' Önceden ödenen para müşterinin hesabında alacak kalır.' : ''}</div>}
            {tupHatali && <span className="kucuk" style={{ color: 'var(--kirmizi-yazi)' }}>Toplam sipariş adedini geçemez.</span>}
          </div>
        )}
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle || tupHatali} onClick={onayla}>Teslim Edildi</button>
        </div>
      </div>
    </div>
  )
}

function Kart({ s, plasiyerler, guncelle, teslim }: { s: S; plasiyerler: P[]; guncelle: (id: number, a: Record<string, unknown>) => void; teslim: () => void }) {
  const dk = dakikaGecti(beklemeBasi(s))
  const renk = bekleRengi(dk)
  const [et, er] = odemeEtiket(s)
  if (s.tip === 'ariza') return (
    <div className="pano-kart" style={{ borderLeftColor: ARIZA_RENK, background: 'var(--ariza-acik)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b style={{ fontSize: 13 }}>{s.musteri}</b><b style={{ color: renk, whiteSpace: 'nowrap' }}>{sureYaz(dk)}</b></div>
      {!bugunMu(beklemeBasi(s)) && <span className="etiket kirmizi" style={{ alignSelf: 'flex-start' }}>{tarih(beklemeBasi(s))} gününden kaldı</span>}
      <span className="etiket" style={{ alignSelf: 'flex-start', background: ARIZA_RENK, color: '#fff' }}>ARIZA KAYDI</span>
      <span className="soluk">{s.semt ?? ''}{s.adres ? ` · ${s.adres}` : ''}</span>
      <span style={{ whiteSpace: 'pre-wrap' }}>{s.notlar}</span>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <button className="dugme" style={{ padding: '4px 8px', fontSize: 12 }} onClick={async () => {
          const c = prompt('Arıza nasıl giderildi?')
          if (!c?.trim()) return
          const { error } = await sb.rpc('ariza_kapat', { p_siparis: s.id, p_cozum: c })
          if (error) { hataKaydet(error); alert(hataMetni(error)) }
        }}>Arıza Giderildi</button>
        <select aria-label="Plasiyeri değiştir" className="dugme" style={{ padding: '4px 6px', fontSize: 12 }} value={s.plasiyer_id ?? ''} onChange={(e) => guncelle(s.id, s.baska_depo ? { plasiyer_id: Number(e.target.value) || null } : plasiyerDegis(plasiyerler, Number(e.target.value) || null))}>
          <option value="">Plasiyer…</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}
        </select>
        <button className="dugme" style={{ padding: '4px 8px', fontSize: 12, color: 'var(--kirmizi)' }} onClick={() => confirm(`${s.musteri} arıza kaydı iptal edilsin mi?`) && guncelle(s.id, { durum: 'iptal' })}>İptal</button>
      </div>
    </div>
  )
  return (
    <div className="pano-kart" style={{ borderLeftColor: renk }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b style={{ fontSize: 13 }}>{s.musteri}</b><b style={{ color: renk, whiteSpace: 'nowrap' }}>{sureYaz(dk)}</b></div>
      {!bugunMu(beklemeBasi(s)) && <span className="etiket kirmizi" style={{ alignSelf: 'flex-start' }}>{tarih(beklemeBasi(s))} gününden kaldı</span>}
      {s.ileri_tarih && <span className="etiket" style={{ alignSelf: 'flex-start', background: '#F0AD4E', color: '#3B2600' }}>İleri tarihli · {saat(s.ileri_tarih)}</span>}
      <span className="soluk">{s.semt ?? ''}{s.adres ? ` · ${s.adres}` : ''}</span>
      <span>{s.urunler}</span>
      {s.baska_depo && <span className="etiket" style={{ alignSelf: 'flex-start', background: 'var(--mavi-acik)', color: 'var(--mavi-yazi)' }}>Depo: {s.depo_ad}</span>}
      {s.notlar && <span style={{ color: 'var(--vurgu-yazi)' }}>Not: {s.notlar}</span>}
      {!!s.tekrar_arama && <span className="etiket kirmizi" style={{ alignSelf: 'flex-start' }}>Tekrar aradı{s.tekrar_arama > 1 ? ` ×${s.tekrar_arama}` : ''} · {saat(s.son_arama ?? null)}</span>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className={`etiket ${er}`}>{et}</span><b>{tl(s.tutar)}</b></div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <button className="dugme" style={{ padding: '4px 8px', fontSize: 12 }} onClick={teslim}>Teslim Edildi</button>
        <select aria-label="Plasiyeri değiştir" className="dugme" style={{ padding: '4px 6px', fontSize: 12 }} value={s.plasiyer_id ?? ''} onChange={(e) => guncelle(s.id, s.baska_depo ? { plasiyer_id: Number(e.target.value) || null } : plasiyerDegis(plasiyerler, Number(e.target.value) || null))}>
          <option value="">Plasiyer…</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}
        </select>
        <button className="dugme" style={{ padding: '4px 8px', fontSize: 12, color: 'var(--kirmizi)' }} onClick={() => confirm(`${s.musteri} siparişi iptal edilsin mi?`) && guncelle(s.id, { durum: 'iptal' })}>İptal</button>
      </div>
    </div>
  )
}
