import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, aramaMetni, hataMetni, telefonGoster } from '../lib/format'
import { arizaliYaz, BEKLEYEN, gunu, MAVA_YIL, satirTutar, type ESatir, type EUrun, type MavaOzet } from '../lib/ekstre'
import Kullanim from '../components/Kullanim'
import { tabloExcel, tabloPdf, tabloYazdir } from '../lib/borclu'
import { useAltSabit } from '../lib/altSabit'
import './klasik.css'
import './musteriEkstresi.css'

type Musteri = { id: number; ad: string | null; soyad: string | null; telefon: string | null; semt: string | null }
type Ek = { makbuz: string; vade: string | null }
type R = ESatir & Ek
const HEPSI = 1_000_000 // ekstre her zaman baştan sona gelir
const ILK = 1000 // çok hareketli müşteride sayfa ağırlaşmasın; toplamlar ve dosyalar hep tamamını içerir
const para = (n: number) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const bak = (n: number) => `${para(Math.abs(n))} (${n < -0.005 ? 'A' : 'B'})`
const gunYaz = (g: string) => g.slice(0, 10).split('-').reverse().join('.')
const buyuk = (v: string) => v.trim().toLocaleUpperCase('tr-TR')
const dosyaAdi = (v: string) => v.replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '')
const ODEME: Record<string, string> = { nakit: 'Nakit', havale: 'Banka', kart: 'Kredi Kartı', cek: 'Çek / Senet', indirim: 'İndirim', iade: 'Nakit İade' }
const urunler = (l: EUrun[] | null) => (l ?? []).map((u) => `${Number(u.adet).toLocaleString('tr-TR')} × ${u.ad}`).join(', ')
const KOLON: { k: string; ad: string; yaz: (x: R) => string; deger?: (x: R) => number | null }[] = [
  { k: 'tarih', ad: 'TARİH', yaz: (x) => gunYaz(x.tarih) },
  { k: 'islem', ad: 'İŞLEM', yaz: (x) => x.islem },
  { k: 'efat', ad: 'EFATNO', yaz: () => '' },
  { k: 'irsaliye', ad: 'İRSALİYE NO', yaz: () => '' },
  { k: 'makbuz', ad: 'MAKBUZ NO', yaz: (x) => x.makbuz },
  { k: 'aciklama', ad: 'AÇIKLAMA', yaz: (x) => [x.mava && urunler(x.satirlar), x.mava && x.islem === 'Sipariş' && x.kisi, x.not, x.aciklama, arizaliYaz(x)].filter(Boolean).join(' · ') },
  { k: 'borc', ad: 'BORÇ', yaz: (x) => (Number(x.borc) ? para(x.borc) : ''), deger: (x) => Number(x.borc) || null },
  { k: 'alacak', ad: 'ALACAK', yaz: (x) => (Number(x.alacak) ? para(x.alacak) : ''), deger: (x) => Number(x.alacak) || null },
  { k: 'bakiye', ad: 'BAKİYE', yaz: (x) => bak(Number(x.bakiye)), deger: (x) => Number(x.bakiye) },
]

async function getir(musteri: number): Promise<{ l: R[]; ozet: MavaOzet | null } | null> {
  const [ana, ek] = await Promise.all([
    sb.rpc('musteri_ekstre_ayrinti', { p_musteri: musteri, p_adet: HEPSI }),
    sb.from('tahsilat').select('zaman, tutar, yontem, makbuz_no, vade').eq('musteri_id', musteri).neq('durum', 'silindi').or('makbuz_no.not.is.null,vade.not.is.null').limit(1000),
  ])
  if (ana.error) throw ana.error
  if (ek.error) hataKaydet(ek.error) // makbuz no ve vade gelmese de ekstre açılır
  if (!ana.data) return null
  const no = (z: string, t: number, y: string | null) => `${+new Date(z)}|${Math.round(t * 100)}|${y}`
  const ekler = new Map((ek.data ?? []).map((t) => [no(t.zaman, Number(t.tutar), t.yontem), { makbuz: t.makbuz_no ?? '', vade: t.vade } as Ek]))
  const d = ana.data as { satirlar: ESatir[]; mava_ozet?: MavaOzet | null }
  return { ozet: d.mava_ozet ?? null, l: d.satirlar.map((s) => ({
    ...s, ...((s.islem === 'Tahsilat' && !s.mava && ekler.get(no(`${s.tarih}+03:00`, Number(s.alacak) - Number(s.borc), s.odeme))) || { makbuz: '', vade: null }),
  })) } // en yeni üstte
}

function Disa({ kapali, disa }: { kapali: boolean; disa: (t: 'yazdir' | 'excel' | 'pdf') => void }) {
  return <div className="me-disa"><button disabled={kapali} onClick={() => disa('yazdir')}>Yazdır</button><button disabled={kapali} onClick={() => disa('excel')}>Excel</button><button disabled={kapali} onClick={() => disa('pdf')}>PDF</button></div>
}

// Satıra tıklayınca açılan pencere: siparişte ürünler, tahsilatta ödeme
function Detay({ s, musteri, kapat }: { s: R; musteri: string; kapat: () => void }) {
  const [sira, setSira] = useState<{ i: number; ters: boolean } | null>(null)
  const [hata, setHata] = useState('')
  const kapatDugme = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    kapatDugme.current?.focus()
    const t = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); kapat() } }
    addEventListener('keydown', t, true); return () => removeEventListener('keydown', t, true)
  }, [kapat])
  const siparis = s.islem === 'Sipariş', baslik = `${s.islem} Detayı`
  const kolon = siparis ? ['Stok', 'Stok Adı', 'Miktar', 'KDV Dahil Birim Fiyat', 'Toplam Tutar', 'Teslim Eden', 'Açıklama', 'İrsaliye', 'EfatNo'] : ['Tahsilat Yapan', 'Ödeme Şekli', 'Banka', 'Vade', 'Açıklama', 'Tutar']
  const sagda = siparis ? [2, 3, 4] : [3, 5]
  const ham: (string | number)[][] = siparis
    ? (s.satirlar ?? []).map((u) => [u.kod ?? '', u.ad, Number(u.adet), Number(u.fiyat), satirTutar(u), s.kisi ?? '', [s.not, Number(u.arizali) > 0 && `${Number(u.arizali)} arızalı değişim`].filter(Boolean).join(' · '), '', ''])
    : [[s.kisi ?? '', s.odeme ? ODEME[s.odeme] ?? s.odeme : '', s.banka ?? '', gunYaz(s.vade ?? gunu(s)), s.aciklama ?? '', Number(s.alacak) - Number(s.borc)]]
  const l = sira ? [...ham].sort((a, b) => { const p = a[sira.i], r = b[sira.i]; return (typeof p === 'number' ? p - (r as number) : p.localeCompare(String(r), 'tr')) * (sira.ters ? -1 : 1) }) : ham
  const yaz = (v: string | number, i: number) => (typeof v === 'string' ? v : siparis && i === 2 ? v.toLocaleString('tr-TR') : para(v))
  const eksik = !s.mava ? '' : siparis ? (ham.length ? '' : 'Bu siparişin ürün bilgisi yok.') : s.aciklama === BEKLEYEN ? '31.12.2026 bakiyesine göre alınmış, ama tahsilat listesi henüz yüklenmediği için tarihi ve ödeme şekli belli olmayan toplam.' : 'Ödeme şekli ve tahsilat yapan, tahsilat listesi yüklenince görünecek.'
  const disa = async (t: 'yazdir' | 'excel' | 'pdf') => {
    const b = `${baslik} · ${musteri} · ${gunYaz(s.tarih)}${s.fis ? ` · fiş ${s.fis}` : ''}`, dosya = `${siparis ? 'siparis' : 'tahsilat'}-${dosyaAdi(musteri)}-${gunu(s)}`
    const alt = kolon.map((_, i) => (i === 0 ? 'TOPLAM' : i === (siparis ? 4 : 5) ? para(siparis ? s.borc : Number(s.alacak) - Number(s.borc)) : '')), metin = l.map((r) => r.map(yaz))
    try {
      if (t === 'yazdir') tabloYazdir(b, kolon, metin, alt, sagda)
      else if (t === 'pdf') await tabloPdf(dosya, b, kolon, metin, alt, sagda)
      else await tabloExcel(dosya, b, kolon, l)
    } catch (e) { hataKaydet(e); setHata(hataMetni(e)) }
  }
  const bos = siparis && !ham.length
  return (
    <div className="pencere-arka me-arka" onClick={(e) => { if (e.target === e.currentTarget) kapat() }}>
      <div className={`me-pencere ${siparis ? '' : 'dar'}`} role="dialog" aria-modal="true" aria-label={baslik}>
        <header><span>{baslik}<small>{gunYaz(s.tarih)}{s.fis ? ` · Fiş ${s.fis}` : ''}</small></span><button ref={kapatDugme} onClick={kapat}>Kapat</button></header>
        <div className="me-ic">
          <Disa kapali={bos} disa={(t) => void disa(t)} />
          {hata && <div className="k-mesaj hata">{hata}</div>}
          <div className="me-kay"><table>
            <thead><tr>{kolon.map((k, i) => <th key={k} aria-sort={sira?.i === i ? (sira.ters ? 'descending' : 'ascending') : undefined}><button onClick={() => setSira((x) => ({ i, ters: x?.i === i && !x.ters }))}><span>{k}</span><i aria-hidden="true">{sira?.i === i ? (sira.ters ? '▼' : '▲') : '⇅'}</i></button></th>)}</tr></thead>
            <tbody>{l.map((r, n) => <tr key={n}>{r.map((v, i) => <td key={i} className={sagda.includes(i) ? 'sag' : ''}>{yaz(v, i)}</td>)}</tr>)}
              {bos && <tr><td colSpan={kolon.length} className="me-bos">{eksik || 'Ürün satırı yok'}</td></tr>}</tbody>
          </table></div>
          {eksik && !bos && <p>{eksik}</p>}
        </div>
      </div>
    </div>
  )
}

// Müşteri Ekstresi: seçilen müşterinin bütün hareketleri, en yeni üstte
export default function MusteriEkstresi() {
  const [q, setQ] = useState('')
  const [musteri, setMusteri] = useState<Musteri | null>(null)
  const [sonuc, setSonuc] = useState<Musteri[] | null>(null)
  const [isaret, setIsaret] = useState(0)
  const [veri, setVeri] = useState<R[] | null>(null)
  const [hata, setHata] = useState('')
  const [suz, setSuz] = useState<Record<string, string>>({})
  const [acik, setAcik] = useState<R | null>(null)
  const [secili, setSecili] = useState<number | null>(null)
  const [hepsi, setHepsi] = useState(false)
  const [ozet, setOzet] = useState<MavaOzet | null>(null)
  const [yilAcik, setYilAcik] = useState(false)
  const istek = useRef(0)
  const kapat = useCallback(() => setAcik(null), [])

  useEffect(() => {
    if (musteri || q.trim().length < 2) { setSonuc(null); return }
    let iptal = false
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data, error }) => {
      if (iptal) return
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setSonuc((data ?? []) as Musteri[]); setIsaret(0) }
    }), 300)
    return () => { iptal = true; clearTimeout(t) }
  }, [q, musteri])
  const ad = musteri ? buyuk(adSoyad(musteri)) : ''
  const sec = (m: Musteri) => { setMusteri(m); setSuz({}); setQ([m.telefon, buyuk(adSoyad(m))].filter(Boolean).join(' - ')); setSonuc(null) }

  const yukle = useCallback(async () => {
    const no = ++istek.current
    setVeri(null); setHata(''); setAcik(null); setSecili(null); setHepsi(false); setOzet(null); setYilAcik(false)
    if (!musteri) return
    try { const l = await getir(musteri.id); if (no !== istek.current) return; if (l) { setVeri(l.l); setOzet(l.ozet) } else setHata('Bu müşterinin ekstresini görme yetkiniz yok.') }
    catch (e) { if (no === istek.current) { hataKaydet(e); setHata(hataMetni(e)) } }
  }, [musteri])
  useEffect(() => { void yukle() }, [yukle])
  const ara = () => { if (musteri) void yukle(); else if (sonuc?.[isaret]) sec(sonuc[isaret]); else setHata('Müşterinin adını ya da telefonunu yazıp listeden seçin.') }
  const tus = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); ara() }
    else if (e.key === 'Escape') setSonuc(null)
    else if (sonuc?.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setIsaret((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + sonuc.length) % sonuc.length) }
  }

  // 2026 kapalıyken en altta "2026 DEVİR" satırı ve 2026 başlığı durur; bir sütunda arama yapılınca 2026'nın içinde de arar
  const suzulu = Object.values(suz).some((x) => x?.trim()), sonMava = useMemo(() => veri?.find((x) => x.mava), [veri]), yil = yilAcik || suzulu
  const liste = useMemo<R[] | null>(() => {
    if (!veri || !sonMava || yil) return veri
    const b = Number(sonMava.bakiye), devir: R = { no: -1, tarih: '2026-12-31', mava: true, islem: 'Devir', fis: null, aciklama: `${MAVA_YIL} DEVİR`, not: null, kisi: null, odeme: null, banka: null, borc: Math.max(b, 0), alacak: Math.max(-b, 0), bakiye: b, satirlar: null, makbuz: '', vade: null }
    return [...veri.filter((x) => !x.mava), devir]
  }, [veri, sonMava, yil])
  const gorunen = useMemo(() => {
    const aranan = KOLON.filter((c) => suz[c.k]?.trim()).map((c) => ({ c, s: c.deger ? suz[c.k].replace(/[.\s]/g, '') : buyuk(suz[c.k]) }))
    return (liste ?? []).filter((x) => aranan.every(({ c, s }) => (c.deger ? c.yaz(x).replace(/[.\s]/g, '').startsWith(s) : s.split(/\s+/).every((p) => buyuk(c.yaz(x)).includes(p)))))
  }, [liste, suz])
  const borc = gorunen.reduce((t, x) => t + Number(x.borc), 0), alacak = gorunen.reduce((t, x) => t + Number(x.alacak), 0)
  const bakiye = veri?.length ? Number(veri[0].bakiye) : 0 // süzgeç açıkken de müşterinin gerçek bakiyesi
  const ekranda = hepsi ? gorunen : gorunen.slice(0, ILK), ilkMava = yil ? ekranda.findIndex((x) => x.mava) : -1
  const yilYeri = sonMava ? (ilkMava < 0 ? ekranda.length : ilkMava) : -1 // 2026 başlığı o yılın hareketlerinin hemen üstünde, kapalıyken en altta
  const yilBasligi = sonMava && (<tr key="yil" className="tikla me-yil" tabIndex={0} aria-expanded={yil} onClick={() => setYilAcik(!yilAcik)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setYilAcik(!yilAcik) } }}>
              <td colSpan={6}><i>{yil ? '▼' : '▶'}</i><b>{MAVA_YIL}</b>{ozet && <span>{ozet.adet.toLocaleString('tr-TR')} hareket</span>}<em>{yil ? 'kapatmak için tıklayın' : 'hareketleri görmek için tıklayın'}</em></td>
              <td className="sag">{ozet ? para(ozet.borc) : ''}</td><td className="sag">{ozet ? para(ozet.alacak) : ''}</td><td className="sag">{bak(Number(sonMava.bakiye))}</td></tr>)
  const { kay, bosluk } = useAltSabit(gorunen)
  const ac = (x: R) => { setSecili(x.no); if (x.islem !== 'Devir') setAcik(x) }

  const disa = async (t: 'yazdir' | 'excel' | 'pdf') => {
    const baslik = `Müşteri Ekstresi · ${[musteri?.telefon, ad].filter(Boolean).join(' - ')}`, dosya = `musteri-ekstresi-${dosyaAdi(ad)}`, kolon = KOLON.map((c) => c.ad)
    const metin = gorunen.map((x) => KOLON.map((c) => c.yaz(x))), alt = ['TOPLAMLAR', '', '', '', '', '', para(borc), para(alacak), bak(bakiye)]
    try {
      if (t === 'yazdir') tabloYazdir(baslik, kolon, metin, alt)
      else if (t === 'pdf') await tabloPdf(dosya, baslik, kolon, metin, alt, [6, 7, 8])
      else await tabloExcel(dosya, baslik, kolon, [...gorunen.map((x) => KOLON.map((c) => (c.deger && c.k !== 'bakiye' ? c.deger(x) : c.yaz(x)))), ['TOPLAMLAR', '', '', '', '', '', borc, alacak, bak(bakiye)]])
    } catch (e) { hataKaydet(e); setHata(hataMetni(e)) }
  }

  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Müşteri Ekstresi</div>
      <div className="k-arac k-tek">
        <div className="ms-ara me-ara">
          <input className="k-kutu" autoFocus placeholder="Müşteri Ara" aria-label="Müşteri ara" value={q} onFocus={(e) => e.target.select()} onChange={(e) => { setHata(''); setMusteri(null); setQ(e.target.value) }} onKeyDown={tus} />
          {sonuc && !musteri && <div className="ms-sonuc" role="listbox">
            {sonuc.map((m, i) => <button key={m.id} type="button" role="option" aria-selected={i === isaret} className={i === isaret ? 'acik' : ''} onMouseEnter={() => setIsaret(i)} onClick={() => sec(m)}><b>{buyuk(adSoyad(m))}</b><span>{[telefonGoster(m.telefon), m.semt].filter(Boolean).join(' · ')}</span></button>)}
            {!sonuc.length && <p>Müşteri bulunamadı.</p>}
          </div>}
        </div>
        <button className="k-btn kirmizi" onClick={ara}>Ara</button>
        {!!veri?.length && <Kullanim satirlar={veri} sinif="me-kullanim" />}
        <Disa kapali={!gorunen.length} disa={(t) => void disa(t)} />
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      <div className="k-liste ms-liste" ref={kay}>
        <table className="k-tablo k-mava me-tablo">
          <thead>
            <tr>{KOLON.map((c) => <th key={c.k}>{c.ad}</th>)}</tr>
            <tr className="k-suz">{KOLON.map((c) => <th key={c.k}><input className="k-kutu" placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => { const v = e.target.value; setSuz((s) => ({ ...s, [c.k]: v })) }} /></th>)}</tr>
          </thead>
          <tbody>
            {ekranda.flatMap((x, i) => [...(i === yilYeri ? [yilBasligi] : []), <tr key={x.no} className={`tikla ${secili === x.no ? 'secili' : ''}`} tabIndex={0} onClick={() => ac(x)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ac(x) } }}>{KOLON.map((c) => <td key={c.k} className={c.deger ? 'sag' : ''}>{c.yaz(x)}</td>)}</tr>])}
            {yilYeri >= ekranda.length && yilBasligi}
            {!hepsi && gorunen.length > ILK && <tr><td colSpan={KOLON.length} style={{ textAlign: 'center' }}><button className="k-btn mavi" onClick={() => setHepsi(true)}>Daha Eski {(gorunen.length - ILK).toLocaleString('tr-TR')} Hareketi de Göster</button></td></tr>}
            {!gorunen.length && <tr><td colSpan={KOLON.length} style={{ textAlign: 'center' }}>{!musteri ? 'Müşteri seçin' : veri ? 'Veri Bulunamadı' : hata ? 'Liste alınamadı' : 'Yükleniyor…'}</td></tr>}
          </tbody>
          <tbody ref={bosluk} aria-hidden="true"><tr className="ms-bosluk"><td colSpan={KOLON.length} /></tr></tbody>
          <tfoot><tr><td colSpan={6}>TOPLAMLAR</td><td>{para(borc)}</td><td>{para(alacak)}</td><td>{bak(bakiye)}</td></tr></tfoot>
        </table>
      </div>
      {acik && <Detay key={acik.no} s={acik} musteri={ad} kapat={kapat} />}
    </main>
  )
}
