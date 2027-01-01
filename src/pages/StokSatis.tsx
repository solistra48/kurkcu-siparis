import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { tabloExcel, tabloPdf, tabloYazdir } from '../lib/borclu'
import './klasik.css'
import './stokSatis.css'

type R = { id: number; fis: number | string | null; zaman: string; musteri: string; musteri_grubu: string; depo_id: number | null; depo: string; teslim: string; grup_id: number | null; grup: string; urun_id: number | null; kod: string; urun: string; adet: number; fiyat: number; tutar: number }
type Sec = { id: number; ad: string }
const say = (n: number, k = 2) => n.toLocaleString('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: 2 })
const buyuk = (v: string) => v.trim().toLocaleUpperCase('tr-TR')

// Sütunlar MAVA'daki sırayla: başlık, ekranda yazan, sıralama değeri
const KOLON: { k: string; ad: string; yaz: (x: R) => string; deger: (x: R) => string | number; sayi?: boolean }[] = [
  { k: 'tarih', ad: 'TARİH', yaz: (x) => (x.id < 0 && saat(x.zaman) === '00:00' ? tarih(x.zaman) : `${tarih(x.zaman)} ${saat(x.zaman)}`), deger: (x) => new Date(x.zaman).getTime() },
  { k: 'musteri', ad: 'MÜŞTERİ', yaz: (x) => x.musteri, deger: (x) => x.musteri },
  { k: 'mgrup', ad: 'MÜŞTERİ GRUBU', yaz: (x) => x.musteri_grubu, deger: (x) => x.musteri_grubu },
  { k: 'depo', ad: 'DEPO', yaz: (x) => x.depo, deger: (x) => x.depo },
  { k: 'teslim', ad: 'TESLİM EDEN', yaz: (x) => x.teslim, deger: (x) => x.teslim },
  { k: 'grup', ad: 'STOK GRUBU', yaz: (x) => x.grup, deger: (x) => x.grup },
  { k: 'kod', ad: 'STOK KODU', yaz: (x) => x.kod, deger: (x) => x.kod },
  { k: 'urun', ad: 'STOK ADI', yaz: (x) => x.urun, deger: (x) => x.urun },
  { k: 'adet', ad: 'MİKTAR', yaz: (x) => say(x.adet, 0), deger: (x) => x.adet, sayi: true },
  { k: 'fiyat', ad: 'FİYAT', yaz: (x) => say(x.fiyat), deger: (x) => x.fiyat, sayi: true },
  { k: 'tutar', ad: 'TUTAR', yaz: (x) => say(x.tutar), deger: (x) => x.tutar, sayi: true },
]
const ILK = 300 // uzun listede sayfa ağırlaşmasın; toplamlar ve dosyalar hep tamamını içerir

// MAVA'dan yüklenen 2026 satışları ay ay istenir; bütün yıl tek istekte sunucunun süre sınırına takılırdı
const MAVA_SON = '2026-12-31'
const aylar = (bas: string, bit: string) => {
  const l: [string, string][] = []
  for (let b = bas < '2026-01-01' ? '2026-01-01' : bas; b <= bit;) {
    const d = new Date(`${b.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1)
    const sonraki = d.toISOString().slice(0, 10), son = new Date(+d - 864e5).toISOString().slice(0, 10)
    l.push([b, son < bit ? son : bit]); b = sonraki
  }
  return l
}
async function satisGetir(bas: string, bit: string): Promise<R[]> {
  const cagir = async (ad: string, b: string, t: string) => { const { data, error } = await sb.rpc(ad, { p_bas: b, p_bit: t }); if (error) throw error; return (data ?? []) as R[] }
  const l: R[] = []
  if (bas <= MAVA_SON) for (const [b, t] of aylar(bas, bit < MAVA_SON ? bit : MAVA_SON)) for (const x of await cagir('mava_satis_detay', b, t)) l.push(x)
  for (const x of await cagir('stok_satis_detay', bas, bit)) l.push(x)
  return l
}

// MAVA'daki Stok Satış Raporu: teslim edilen her satış satırı, sütun sütun süzülür
export default function StokSatis({ ozeteGec }: { ozeteGec: () => void }) {
  const [bas, setBas] = useState(bugunIst())
  const [bit, setBit] = useState(bugunIst())
  const [veri, setVeri] = useState<R[] | null>(null)
  const [hata, setHata] = useState('')
  const [depolar, setDepolar] = useState<Sec[]>([])
  const [gruplar, setGruplar] = useState<Sec[]>([])
  const [urunler, setUrunler] = useState<(Sec & { grup_id: number | null })[]>([])
  const [depo, setDepo] = useState(''), [grup, setGrup] = useState(''), [urun, setUrun] = useState('')
  const [suz, setSuz] = useState<Record<string, string>>({})
  const [sira, setSira] = useState<{ k: string; ters: boolean }>({ k: 'tarih', ters: false })
  const [hepsi, setHepsi] = useState(false)
  const sonIstek = useRef(0)

  const yukle = useCallback(async () => {
    if (!bas || !bit) return
    const no = ++sonIstek.current
    setVeri(null); setHata(''); setHepsi(false)
    try { const l = await satisGetir(bas, bit); if (no === sonIstek.current) setVeri(l) }
    catch (e) { if (no === sonIstek.current) { hataKaydet(e); setHata(hataMetni(e)); setVeri([]) } } // tarih bu arada değiştiyse eskisi yazılmaz
  }, [bas, bit])
  useEffect(() => { void yukle() }, [yukle])
  useEffect(() => {
    sb.from('depo').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setDepolar(data ?? []))
    sb.from('urun_grubu').select('id, ad').order('sira').then(({ data }) => setGruplar(data ?? []))
    sb.from('urun').select('id, ad, grup_id').order('ad').then(({ data }) => setUrunler(data ?? []))
  }, [])

  const gorunen = useMemo(() => {
    const aranan = KOLON.filter((c) => suz[c.k]?.trim()).map((c) => ({ c, q: c.sayi ? suz[c.k].replace(/[.\s]/g, '') : buyuk(suz[c.k]) }))
    const l = (veri ?? []).filter((x) => (!depo || x.depo_id === Number(depo)) && (!grup || x.grup_id === Number(grup)) && (!urun || x.urun_id === Number(urun))
      && aranan.every(({ c, q }) => (c.sayi ? c.yaz(x).replace(/\./g, '').startsWith(q) : q.split(/\s+/).every((p) => buyuk(c.yaz(x)).includes(p)))))
    const s = KOLON.find((c) => c.k === sira.k)!, y = sira.ters ? -1 : 1
    return l.sort((a, b) => { const p = s.deger(a), q = s.deger(b); return (typeof p === 'number' ? p - (q as number) : p.localeCompare(q as string, 'tr')) * y || a.id - b.id })
  }, [veri, suz, depo, grup, urun, sira])
  const adet = gorunen.reduce((t, x) => t + x.adet, 0), tutar = gorunen.reduce((t, x) => t + x.tutar, 0)
  const ort = adet > 0 ? say(tutar / adet) : ''
  const suzgecVar = !!depo || !!grup || !!urun || Object.values(suz).some((v) => v.trim())

  const baslik = `Stok Satış Raporu · ${bas === bit ? tarih(bas) : `${tarih(bas)} – ${tarih(bit)}`}`, dosya = `stok-satis-${bas}${bas === bit ? '' : `-${bit}`}`
  const metin = () => gorunen.map((x) => KOLON.map((c) => c.yaz(x)))
  const alt = ['TOPLAM', '', '', '', '', '', 'Ort. fiyat', ort, say(adet, 0), '', say(tutar)]
  const disa = async (t: 'yazdir' | 'pdf' | 'excel') => {
    const ad = KOLON.map((c) => c.ad)
    try {
      if (t === 'yazdir') tabloYazdir(baslik, ad, metin(), alt)
      else if (t === 'pdf') await tabloPdf(dosya, baslik, ad, metin(), alt, [8, 9, 10])
      else await tabloExcel(dosya, baslik, ad, [...gorunen.map((x) => KOLON.map((c) => (c.sayi ? c.deger(x) : c.yaz(x)))), ['TOPLAM', '', '', '', '', '', '', '', adet, adet > 0 ? Math.round(tutar / adet * 100) / 100 : null, tutar]])
    } catch (e) { hataKaydet(e); setHata(hataMetni(e)) }
  }
  return (
    <div className="ss klasik">
      <h2>Stok Satış Raporu</h2>
      <div className="ss-ust">
        <input type="date" className="k-kutu" value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
        <input type="date" className="k-kutu" value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
        <select className="k-kutu" value={depo} onChange={(e) => setDepo(e.target.value)} aria-label="Depo"><option value="">Tüm Depolar</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select>
        <select className="k-kutu" value={grup} onChange={(e) => { setGrup(e.target.value); setUrun('') }} aria-label="Stok grubu"><option value="">Tüm Stok Grupları</option>{gruplar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select>
        <select className="k-kutu" value={urun} onChange={(e) => setUrun(e.target.value)} aria-label="Stok"><option value="">Tüm Stoklar</option>{urunler.filter((u) => !grup || u.grup_id === Number(grup)).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select>
        <button className="ss-ara" onClick={() => void yukle()}>Ara</button>
        {suzgecVar && <button onClick={() => { setSuz({}); setDepo(''); setGrup(''); setUrun('') }}>Filtreyi Temizle</button>}
      </div>
      <div className="ss-ust">
        <button disabled={!gorunen.length} onClick={() => void disa('yazdir')}>Yazdır</button>
        <button disabled={!gorunen.length} onClick={() => void disa('pdf')}>PDF</button>
        <button disabled={!gorunen.length} onClick={() => void disa('excel')}>Excel</button>
        <button style={{ marginLeft: 'auto' }} onClick={ozeteGec}>Ürün Toplamları</button>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <div className="ss-kap">
        <table>
          <thead>
            <tr>{KOLON.map((c) => <th key={c.k} aria-sort={sira.k === c.k ? (sira.ters ? 'descending' : 'ascending') : undefined}><button onClick={() => setSira((s) => ({ k: c.k, ters: s.k === c.k && !s.ters }))}>{c.ad}<i>{sira.k !== c.k ? '⇅' : sira.ters ? '▼' : '▲'}</i></button></th>)}</tr>
            <tr className="ss-suz">{KOLON.map((c) => <th key={c.k}><input className={suz[c.k]?.trim() ? 'dolu' : ''} placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => { const v = e.target.value; setSuz((s) => ({ ...s, [c.k]: v })) }} /></th>)}</tr>
          </thead>
          <tbody>
            {(hepsi ? gorunen : gorunen.slice(0, ILK)).map((x) => <tr key={x.id} title={`Fiş ${x.fis}`}>{KOLON.map((c) => <td key={c.k} className={c.sayi ? 'sayi' : ''}>{c.yaz(x)}</td>)}</tr>)}
            {!hepsi && gorunen.length > ILK && <tr><td colSpan={11} className="ss-bos"><button onClick={() => setHepsi(true)}>Kalan {gorunen.length - ILK} Satırı da Göster</button></td></tr>}
            {!gorunen.length && <tr><td colSpan={11} className="ss-bos">{veri ? 'Veri bulunamadı' : 'Yükleniyor…'}</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={5}>{gorunen.length} satır</td><td className="sayi">Ortalama Fiyat</td><td className="sayi">{ort}</td><td className="sayi">Toplamlar</td><td className="sayi">{say(adet, 0)}</td><td /><td className="sayi">{say(tutar)}</td></tr></tfoot>
        </table>
      </div>
    </div>
  )
}
