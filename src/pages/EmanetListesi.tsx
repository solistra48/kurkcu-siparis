import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { hataKaydet } from '../lib/supabase'
import { hataMetni, tarih, telefonGoster } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { tabloExcel, tabloPdf, tabloYazdir } from '../lib/borclu'
import { useAltSabit } from '../lib/altSabit'
import { emanetListesi, type EmanetR as R } from '../lib/emanetListe'
import { EMANET_DEGISTI, EmanetAl, useEmanetler } from '../components/Emanet'
import './klasik.css'

const buyuk = (v: string) => v.trim().toLocaleUpperCase('tr-TR')
const gunu = (z: string) => new Date(+new Date(z) + 3 * 3600e3).toISOString().slice(0, 10)
const KOLON: { k: string; ad: string; yaz: (x: R) => string; deger: (x: R) => string | number }[] = [
  { k: 'tarih', ad: 'TARİH', yaz: (x) => tarih(x.zaman), deger: (x) => x.zaman },
  { k: 'fis', ad: 'FİŞ NO', yaz: (x) => String(x.fis), deger: (x) => x.fis },
  { k: 'musteri', ad: 'MÜŞTERİ', yaz: (x) => x.musteri, deger: (x) => x.musteri },
  { k: 'telefon', ad: 'TELEFON', yaz: (x) => telefonGoster(x.telefon), deger: (x) => x.telefon },
  { k: 'urun', ad: 'EMANET ÜRÜN', yaz: (x) => x.urun, deger: (x) => x.urun },
  { k: 'plasiyer', ad: 'PLASİYER', yaz: (x) => x.plasiyer, deger: (x) => x.plasiyer },
  { k: 'durum', ad: 'DURUM', yaz: (x) => (x.alindi ? `Alındı ${tarih(x.alindi)}` : 'Müşteride'), deger: (x) => x.alindi ?? '' },
  { k: 'adet', ad: 'ADET', yaz: (x) => x.adet.toLocaleString('tr-TR'), deger: (x) => x.adet },
]

// Boşu müşteride kalan tüp ve damacanalar: bugünle açılır; "Bütün tarihler" eski günlerden kalanları da gösterir
export default function EmanetListesi() {
  const [bas, setBas] = useState(bugunIst())
  const [bit, setBit] = useState(bugunIst())
  const [hepsi, setHepsi] = useState(false)
  const [durum, setDurum] = useState<'' | 'musteride' | 'alindi'>('')
  const [veri, setVeri] = useState<R[] | null>(null)
  const [hata, setHata] = useState('')
  const [suz, setSuz] = useState<Record<string, string>>({})
  const [sira, setSira] = useState({ k: 'tarih', ters: true })
  const [al, setAl] = useState<R | null>(null)
  const emanetler = useEmanetler([al?.musteri_id])
  const istek = useRef(0)
  const yukle = useCallback(async () => {
    const no = ++istek.current
    try { const l = await emanetListesi(); if (no === istek.current) { setVeri(l); setHata('') } } catch (e) { if (no === istek.current) { hataKaydet(e); setHata(hataMetni(e)) } }
  }, [])
  useEffect(() => { void yukle(); addEventListener(EMANET_DEGISTI, yukle); return () => removeEventListener(EMANET_DEGISTI, yukle) }, [yukle])

  const gorunen = useMemo(() => {
    const aranan = KOLON.filter((c) => suz[c.k]?.trim())
    const uyar = (x: R, c: (typeof KOLON)[number]) => { const s = suz[c.k]; return c.k === 'telefon' ? x.telefon.includes(s.replace(/\D/g, '')) : buyuk(s).split(/\s+/).every((p) => buyuk(c.yaz(x)).includes(p)) }
    const l = (veri ?? []).filter((x) => (hepsi || (gunu(x.zaman) >= bas && gunu(x.zaman) <= bit)) && (!durum || (durum === 'alindi') === !!x.alindi) && aranan.every((c) => uyar(x, c)))
    const c = KOLON.find((x) => x.k === sira.k)!, y = sira.ters ? -1 : 1
    return l.sort((a, b) => { const p = c.deger(a), r = c.deger(b); return (typeof p === 'number' ? p - (r as number) : p.localeCompare(r as string, 'tr')) * y || a.satir - b.satir })
  }, [veri, suz, sira, hepsi, bas, bit, durum])
  const topla = (l: R[]) => l.reduce((t, x) => t + x.adet, 0), adet = topla(gorunen), musteride = topla(gorunen.filter((x) => !x.alindi))
  const eski = hepsi ? 0 : topla((veri ?? []).filter((x) => !x.alindi && (gunu(x.zaman) < bas || gunu(x.zaman) > bit)))
  const { kay, bosluk } = useAltSabit(gorunen)

  const disa = async (t: 'yazdir' | 'excel' | 'pdf') => {
    const aralik = hepsi ? 'bütün tarihler' : bas === bit ? tarih(bas) : `${tarih(bas)} – ${tarih(bit)}`, baslik = `Emanet Listesi · ${aralik}`, dosya = `emanet-listesi-${hepsi ? 'tumu' : bas === bit ? bas : `${bas}-${bit}`}`
    const kolon = KOLON.map((c) => c.ad), metin = gorunen.map((x) => KOLON.map((c) => c.yaz(x))), alt = ['TOPLAM', '', '', '', '', '', `Müşteride: ${musteride}`, String(adet)]
    try {
      if (t === 'yazdir') tabloYazdir(baslik, kolon, metin, alt)
      else if (t === 'pdf') await tabloPdf(dosya, baslik, kolon, metin, alt, [7])
      else await tabloExcel(dosya, baslik, kolon, [...gorunen.map((x) => KOLON.map((c) => (c.k === 'adet' ? x.adet : c.yaz(x)))), [...alt.slice(0, 7), adet]])
    } catch (e) { hataKaydet(e); setHata(hataMetni(e)) }
  }
  const alSatir = al && emanetler[al.musteri_id]
  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Emanet Listesi</div>
      <div className="k-arac k-tek">
        <input type="date" className="k-kutu" disabled={hepsi} value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç tarihi" />
        <input type="date" className="k-kutu" disabled={hepsi} value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş tarihi" />
        <button className={`k-btn ${hepsi ? 'mavi' : 'beyaz'}`} aria-pressed={hepsi} onClick={() => setHepsi((x) => !x)}>Bütün tarihler</button>
        <select className="k-kutu" style={{ width: 170 }} value={durum} onChange={(e) => setDurum(e.target.value as typeof durum)} aria-label="Durum"><option value="">Hepsi</option><option value="musteride">Hâlâ müşteride</option><option value="alindi">Geri alınanlar</option></select>
        <button className="k-btn kirmizi" onClick={() => void yukle()}>Ara</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => void disa('yazdir')}>Yazdır</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => void disa('excel')}>Excel</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => void disa('pdf')}>PDF</button>
        {eski > 0 && <button className="k-btn turuncu" style={{ marginLeft: 12 }} onClick={() => { setHepsi(true); setDurum('musteride') }}>Diğer günlerden müşteride {eski} adet daha var · göster</button>}
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      <div className="k-liste ms-liste" ref={kay}>
        <table className="k-tablo k-mava">
          <thead>
            <tr>{KOLON.map((c) => <th key={c.k} aria-sort={sira.k === c.k ? (sira.ters ? 'descending' : 'ascending') : undefined}><button onClick={() => setSira((s) => ({ k: c.k, ters: s.k === c.k && !s.ters }))}><span>{c.ad}</span><i aria-hidden="true" className={sira.k === c.k ? 'var' : undefined}>{sira.k === c.k ? (sira.ters ? '▼' : '▲') : '⇅'}</i></button></th>)}<th style={{ width: 120 }}>İŞLEM</th></tr>
            <tr className="k-suz">{KOLON.map((c) => <th key={c.k}><input className="k-kutu" placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => { const v = e.target.value; setSuz((s) => ({ ...s, [c.k]: v })) }} /></th>)}<th /></tr>
          </thead>
          <tbody>
            {gorunen.map((x) => <tr key={x.id}>{KOLON.map((c) => <td key={c.k} style={c.k === 'adet' ? { textAlign: 'right' } : c.k === 'durum' ? { color: x.alindi ? 'var(--yesil-yazi)' : 'var(--turuncu)', fontWeight: 700 } : undefined}>{c.yaz(x)}</td>)}
              <td>{!x.alindi && <button className="k-btn yesil el-al" onClick={() => setAl(x)}>Emaneti aldım</button>}</td></tr>)}
            {!gorunen.length && <tr><td colSpan={KOLON.length + 1} style={{ textAlign: 'center' }}>{veri ? 'Emanet kaydı yok' : hata ? 'Liste alınamadı' : 'Yükleniyor…'}</td></tr>}
          </tbody>
          <tbody ref={bosluk} aria-hidden="true"><tr className="ms-bosluk"><td colSpan={KOLON.length + 1} /></tr></tbody>
          <tfoot><tr><td colSpan={6}>TOPLAM</td><td>Müşteride: {musteride}</td><td>{adet}</td><td /></tr></tfoot>
        </table>
      </div>
      {al && alSatir && <EmanetAl l={alSatir} ad={al.musteri} kapat={() => setAl(null)} />}
    </main>
  )
}
