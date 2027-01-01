import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, aramaMetni, hataMetni, tarih, telefonGoster } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { tabloExcel, tabloPdf, tabloYazdir } from '../lib/borclu'
import { useAltSabit } from '../lib/altSabit'
import './klasik.css'

type Musteri = { id: number; ad: string | null; soyad: string | null; telefon: string | null; semt: string | null }
type R = { id: number; fis: number | string; zaman: string; kod: string; urun: string; adet: number; fiyat: number; tutar: number }
type Ham = { fis_no: number; teslim_zamani: string; satirlar: { id: number; adet: number; birim_fiyat: number; urun: { kod: string | null; ad: string } | null }[] }
const say = (n: number, k = 2) => n.toLocaleString('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: 2 })
const buyuk = (v: string) => v.trim().toLocaleUpperCase('tr-TR')
const KOLON: { k: string; ad: string; yaz: (x: R) => string; deger: (x: R) => string | number; sayi?: boolean }[] = [
  { k: 'tarih', ad: 'TARİH', yaz: (x) => tarih(x.zaman), deger: (x) => +new Date(x.zaman) },
  { k: 'fis', ad: 'FİŞ NO', yaz: (x) => String(x.fis), deger: (x) => Number(x.fis) || 0 },
  { k: 'kod', ad: 'STOK KODU', yaz: (x) => x.kod, deger: (x) => x.kod },
  { k: 'urun', ad: 'STOK ADI', yaz: (x) => x.urun, deger: (x) => x.urun },
  { k: 'adet', ad: 'MİKTAR', yaz: (x) => say(x.adet, 0), deger: (x) => x.adet, sayi: true },
  { k: 'fiyat', ad: 'BİRİM FİYAT', yaz: (x) => say(x.fiyat), deger: (x) => x.fiyat, sayi: true },
  { k: 'tutar', ad: 'TOPLAM TUTAR', yaz: (x) => say(x.tutar), deger: (x) => x.tutar, sayi: true },
]

async function getir(musteri: number, bas: string, bit: string) {
  const son = new Date(+new Date(`${bit}T00:00:00+03:00`) + 864e5).toISOString(), l: R[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('siparis').select('fis_no, teslim_zamani, satirlar:siparis_satir(id, adet, birim_fiyat, urun:urun_id(kod, ad))')
      .eq('musteri_id', musteri).eq('durum', 'teslim').gte('teslim_zamani', `${bas}T00:00:00+03:00`).lt('teslim_zamani', son).order('teslim_zamani').order('id').range(i, i + 999)
    if (error) throw error
    for (const s of (data ?? []) as unknown as Ham[]) for (const x of s.satirlar) l.push({ id: x.id, fis: s.fis_no, zaman: s.teslim_zamani, kod: x.urun?.kod ?? '', urun: x.urun?.ad ?? '', adet: Number(x.adet), fiyat: Number(x.birim_fiyat), tutar: Number(x.adet) * Number(x.birim_fiyat) })
    if ((data?.length ?? 0) < 1000) break
  }
  return bas <= '2026-12-31' ? [...await mavaGetir(musteri, bas, bit), ...l] : l
}
// 2026 alışları MAVA'dan yüklenen hareketlerden; 2025'ten devreden borç ürün değildir, yazılmaz
type MavaHam = { sira: number; tarih: string; fis: string | null; satirlar: { kod: string | null; ad: string; adet: number; fiyat: number; tutar?: number }[] }
async function mavaGetir(musteri: number, bas: string, bit: string) {
  const son = new Date(Date.parse(bit) + 864e5).toISOString().slice(0, 10), l: R[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('aktarim_mava_hareket').select('sira, tarih, fis, satirlar, mava_yukleme!inner(durum)').eq('musteri_id', musteri).eq('mava_yukleme.durum', 'aktif').eq('tahsilat', false).not('satirlar', 'is', null)
      .gte('tarih', bas).lt('tarih', son).order('sira').range(i, i + 999)
    if (error) throw error
    for (const h of (data ?? []) as unknown as MavaHam[]) h.satirlar.forEach((x, k) => { if (x.ad !== 'DEVİR 2025') l.push({ id: -1e9 + h.sira * 1000 + k, fis: h.fis ?? '', zaman: `${h.tarih}+03:00`, kod: x.kod ?? '', urun: x.ad, adet: Number(x.adet), fiyat: Number(x.fiyat), tutar: Number(x.tutar ?? Number(x.adet) * Number(x.fiyat)) }) })
    if ((data?.length ?? 0) < 1000) return l
  }
}

// MAVA'daki Müşteri Stok Detaylı Rapor: seçilen müşteriye teslim edilen ürünler, satır satır
export default function MusteriStok() {
  const [bas, setBas] = useState(`${bugunIst().slice(0, 8)}01`)
  const [bit, setBit] = useState(bugunIst())
  const [q, setQ] = useState('')
  const [musteri, setMusteri] = useState<Musteri | null>(null)
  const [sonuc, setSonuc] = useState<Musteri[] | null>(null)
  const [isaret, setIsaret] = useState(0)
  const [veri, setVeri] = useState<R[] | null>(null)
  const [hata, setHata] = useState('')
  const [suz, setSuz] = useState<Record<string, string>>({})
  const [sira, setSira] = useState({ k: 'tarih', ters: false })
  const istek = useRef(0)

  useEffect(() => {
    if (musteri || q.trim().length < 2) { setSonuc(null); return }
    let iptal = false
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data, error }) => {
      if (iptal) return
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setSonuc((data ?? []) as Musteri[]); setIsaret(0) }
    }), 300)
    return () => { iptal = true; clearTimeout(t) }
  }, [q, musteri])
  const sec = (m: Musteri) => { setMusteri(m); setQ(adSoyad(m).toLocaleUpperCase('tr-TR')); setSonuc(null) }

  const yukle = useCallback(async () => {
    const no = ++istek.current
    setVeri(null); setHata('')
    if (!musteri || !bas || !bit) return
    try { const l = await getir(musteri.id, bas, bit); if (no === istek.current) setVeri(l) }
    catch (e) { if (no === istek.current) { hataKaydet(e); setHata(hataMetni(e)) } }
  }, [musteri, bas, bit])
  useEffect(() => { void yukle() }, [yukle])
  const ara = () => { if (musteri) void yukle(); else if (sonuc?.[isaret]) sec(sonuc[isaret]); else setHata('Müşterinin adını ya da telefonunu yazıp listeden seçin.') }
  const tus = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); ara() }
    else if (e.key === 'Escape') setSonuc(null)
    else if (sonuc?.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setIsaret((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + sonuc.length) % sonuc.length) }
  }

  const gorunen = useMemo(() => {
    const aranan = KOLON.filter((c) => suz[c.k]?.trim()).map((c) => ({ c, s: c.sayi ? suz[c.k].replace(/[.\s]/g, '') : buyuk(suz[c.k]) }))
    const l = (veri ?? []).filter((x) => aranan.every(({ c, s }) => (c.sayi ? c.yaz(x).replace(/\./g, '').startsWith(s) : s.split(/\s+/).every((p) => buyuk(c.yaz(x)).includes(p)))))
    const c = KOLON.find((x) => x.k === sira.k)!, y = sira.ters ? -1 : 1
    return l.sort((a, b) => { const p = c.deger(a), r = c.deger(b); return (typeof p === 'number' ? p - (r as number) : p.localeCompare(r as string, 'tr')) * y || a.id - b.id })
  }, [veri, suz, sira])
  const adet = gorunen.reduce((t, x) => t + x.adet, 0), tutar = gorunen.reduce((t, x) => t + x.tutar, 0), ort = adet > 0 ? tutar / adet : null
  const { kay, bosluk } = useAltSabit(gorunen)

  const disa = async (t: 'yazdir' | 'excel' | 'pdf') => {
    if (!musteri) return
    const ad = adSoyad(musteri).toLocaleUpperCase('tr-TR'), baslik = `Müşteri Stok Detaylı Rapor · ${ad} · ${tarih(bas)} – ${tarih(bit)}`
    const dosya = `musteri-stok-${ad.replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '')}-${bas}-${bit}`, kolon = KOLON.map((c) => c.ad)
    const metin = gorunen.map((x) => KOLON.map((c) => c.yaz(x))), alt = ['TOPLAMLAR', '', '', '', say(adet, 0), ort == null ? '' : `ORT: ${say(ort)}`, say(tutar)]
    try {
      if (t === 'yazdir') tabloYazdir(baslik, kolon, metin, alt)
      else if (t === 'pdf') await tabloPdf(dosya, baslik, kolon, metin, alt, [4, 5, 6])
      else await tabloExcel(dosya, baslik, kolon, [...gorunen.map((x) => KOLON.map((c) => (c.sayi ? c.deger(x) : c.yaz(x)))), ['TOPLAMLAR', '', '', '', adet, ort == null ? null : Math.round(ort * 100) / 100, tutar]])
    } catch (e) { hataKaydet(e); setHata(hataMetni(e)) }
  }

  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Müşteri Stok Detaylı Rapor</div>
      <div className="k-arac k-tek">
        <div className="ms-ara">
          <input className="k-kutu" autoFocus placeholder="Müşteri Ara" aria-label="Müşteri ara" value={q} onFocus={(e) => e.target.select()} onChange={(e) => { setHata(''); setMusteri(null); setQ(e.target.value) }} onKeyDown={tus} />
          {sonuc && !musteri && <div className="ms-sonuc" role="listbox">
            {sonuc.map((m, i) => <button key={m.id} type="button" role="option" aria-selected={i === isaret} className={i === isaret ? 'acik' : ''} onMouseEnter={() => setIsaret(i)} onClick={() => sec(m)}><b>{adSoyad(m).toLocaleUpperCase('tr-TR')}</b><span>{[telefonGoster(m.telefon), m.semt].filter(Boolean).join(' · ')}</span></button>)}
            {!sonuc.length && <p>Müşteri bulunamadı.</p>}
          </div>}
        </div>
        <input type="date" className="k-kutu" value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç tarihi" />
        <input type="date" className="k-kutu" value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş tarihi" />
        <button className="k-btn kirmizi" onClick={ara}>Ara</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => void disa('yazdir')}>Yazdır</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => void disa('excel')}>Excel</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => void disa('pdf')}>PDF</button>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      <div className="k-liste ms-liste" ref={kay}>
        <table className="k-tablo k-mava">
          <thead>
            <tr>{KOLON.map((c) => <th key={c.k} aria-sort={sira.k === c.k ? (sira.ters ? 'descending' : 'ascending') : undefined}><button onClick={() => setSira((s) => ({ k: c.k, ters: s.k === c.k && !s.ters }))}><span>{c.ad}</span><i aria-hidden="true" className={sira.k === c.k ? 'var' : undefined}>{sira.k === c.k ? (sira.ters ? '▼' : '▲') : '⇅'}</i></button></th>)}</tr>
            <tr className="k-suz">{KOLON.map((c) => <th key={c.k}><input className="k-kutu" placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => { const v = e.target.value; setSuz((s) => ({ ...s, [c.k]: v })) }} /></th>)}</tr>
          </thead>
          <tbody>
            {gorunen.map((x) => <tr key={x.id}>{KOLON.map((c) => <td key={c.k} style={c.sayi ? { textAlign: 'right' } : undefined}>{c.yaz(x)}</td>)}</tr>)}
            {!gorunen.length && <tr><td colSpan={KOLON.length} style={{ textAlign: 'center' }}>{!musteri ? 'Müşteri seçin' : veri ? 'Veri Bulunamadı' : hata ? 'Liste alınamadı' : 'Yükleniyor…'}</td></tr>}
          </tbody>
          <tbody ref={bosluk} aria-hidden="true"><tr className="ms-bosluk"><td colSpan={KOLON.length} /></tr></tbody>
          <tfoot><tr><td colSpan={4}>TOPLAMLAR</td><td>{say(adet)}</td><td>ORT : {ort == null ? '0,00' : say(ort)}</td><td>{say(tutar)}</td></tr></tfoot>
        </table>
      </div>
    </main>
  )
}
