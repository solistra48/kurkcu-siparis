import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import type { Kontrol } from '../components/DepoKontrol'
import { boy, kisaAd } from '../lib/tup'
import { hesapla } from '../lib/hesapla'
import './klasik.css'
import './tupHesabi.css'

// Dolu-Boş Excel'indeki günlük düzen: devir, dolum, depolardaki dolular, satış, boşlar, genel kontrol; en altta toplam fark
export const TURLER = ['2', 'Uzun', '12 İZO', 'Şiş.', '24', '24 PRO', '45', 'PR', '2 Marin', 'DAM'] as const
export const TUR_AD: Record<string, string> = { 2: '2 KG', '2 Marin': '2 MARİN', Uzun: '12 UZUN', '12 İZO': '12 İZOMAX', 'Şiş.': '12 ŞİŞMAN', 24: '24 KG', '24 PRO': '24 PROMAX', 45: '45 SANAYİ', PR: '45 PROPAN', DAM: 'DAMACANA' }
export const BOYLAR = ['2', '12', '24', '45', 'DAM'] as const
export const BOY_AD: Record<string, string> = { 2: '2 KG', 12: '12 KG', 24: '24 KG', 45: '45 KG', DAM: 'DAMACANA' }
const bugunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)

type Ozet = { depo_id: number; urun_id: number; depozit_iade: number; takas_verilen_dolu: number; takas_verilen_bos: number; takas_alinan_dolu: number; takas_alinan_bos: number }
type Dolum = { depo_id: number; urun_id: number; dolum: number; bos_giden: number }
type Satir = Kontrol & { dolum: number; bosGiden: number; iade: number; tvD: number; tvB: number; taD: number; taB: number; tur: string; boy: string; hesapta: boolean; devirD: number; devirB: number; netD: number; netB: number; dolu: number; bos: number; farkD: number; farkT: number }
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }
type Birim = { ad: string; ids: number[]; alt?: boolean } // ana depo ve araçları tek birim

function cevir(k: Kontrol, o?: Ozet, dl?: Dolum): Satir {
  const netD = k.giren_dolu - k.cikan_dolu + k.arizali, netB = k.giren_bos - k.cikan_bos
  const ilk = !k.devir_gun, hesapta = !ilk || k.beyan_dolu != null || k.beyan_bos != null
  // Sayılmayan yerde olması gereken adet geçerli; ilk sayımda devir, sayımdan geriye doğru bulunur (fark çıkmaz)
  const dolu = k.beyan_dolu ?? k.olmali_dolu ?? 0, bos = k.beyan_bos ?? k.olmali_bos ?? 0
  const devirD = k.onceki_dolu ?? dolu - netD + k.satis, devirB = k.onceki_bos ?? bos - netB - k.bos_alinan - k.emanet_iade
  return { ...k, dolum: dl?.dolum ?? 0, bosGiden: dl?.bos_giden ?? 0, iade: o?.depozit_iade ?? 0, tvD: o?.takas_verilen_dolu ?? 0, tvB: o?.takas_verilen_bos ?? 0, taD: o?.takas_alinan_dolu ?? 0, taB: o?.takas_alinan_bos ?? 0, tur: kisaAd(k.urun), boy: boy(k.urun), hesapta, devirD, devirB, netD, netB, dolu, bos, farkD: ilk ? 0 : dolu - k.olmali_dolu!, farkT: ilk ? 0 : dolu + bos - k.olmali_dolu! - k.olmali_bos! }
}
const topla = (l: Satir[], f: (x: Satir) => number) => l.reduce((t, x) => t + f(x), 0)
const bosSifir = (n: number) => (n ? n.toLocaleString('tr-TR') : '')
const isaretli = (n: number) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('tr-TR')}` : '')
const FarkH = ({ n }: { n: number }) => <span className={n < 0 ? 'th-eksik' : n > 0 ? 'th-fazla' : 'th-tam'}>{n === 0 ? 'Tam' : `${Math.abs(n)} ${n < 0 ? 'eksik' : 'fazla'}`}</span>
const farkYaz = (n: number) => (n === 0 ? 'Tam' : `${Math.abs(n)} ${n < 0 ? 'eksik' : 'fazla'}`)

const SEKMELER = [['ozet', 'Genel Kontrol'], ['dolu', 'Dolular'], ['bos', 'Boşlar'], ['satis', 'Satış'], ['fark', 'Depo Farkları']] as const

// Akşam elle yazılabilen satırlar; yazılmayan kutuda programın bulduğu adet geçerlidir
type Kalem = 'takas_giden' | 'takas_gelen' | 'depozit' | 'depozit_iade' | 'emanet_kalan' | 'emanet_gelen'
const KALEMLER: [Kalem, string, 1 | -1, (x: Satir) => number][] = [
  ['takas_giden', 'Takas giden', -1, (x) => x.tvD + x.tvB], ['takas_gelen', 'Takas gelen', 1, (x) => x.taD + x.taB],
  ['depozit', 'Depozit', -1, (x) => x.depozitli + x.iade], ['depozit_iade', 'Depozit iade', 1, (x) => x.iade],
  ['emanet_kalan', 'Emanet kalan', -1, (x) => x.emanet], ['emanet_gelen', 'Emanet gelen', 1, (x) => x.emanet_iade],
]
type Hucre = (l: Satir[], boylar: readonly string[]) => number
type Sira = { ad: string; f: Hucre; kalem?: Kalem; l?: Satir[]; tip?: 'ara' | 'fark' | 'vurgu' | 'isaret'; not?: string; alt?: boolean }

export default function TupHesabi({ gun: disGun }: { gun?: string }) {
  const [icGun, setIcGun] = useState(bugunIst())
  const gun = disGun ?? icGun
  const [veri, setVeri] = useState<{ l: Satir[]; diger: Kontrol[]; depolar: Depo[]; gonderen: Set<number>; beklenen: Set<number>; elle: Record<string, number> } | null>(null)
  const [hata, setHata] = useState('')
  const [anaAcik, setAnaAcik] = useState(false)
  const [yazi, setYazi] = useState<Record<string, string>>({}) // henüz kaydedilmemiş elle adetler
  const [kayit, setKayit] = useState<[string, string] | null>(null)
  const [bekle, setBekle] = useState(false)
  const [sekme, setSekme] = useState<string>('ozet')
  const yukle = useCallback(async () => {
    const [k, d, g, p, o, e2, dm] = await Promise.all([
      sb.rpc('depo_kontrol', { p_gun: gun }), sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).eq('sayim_disi', false).order('id'),
      sb.from('depo_sayim_gonderim').select('depo_id').eq('gun', gun), sb.from('plasiyer').select('depo_id').eq('aktif', true),
      sb.rpc('tup_hareket_ozeti', { p_gun: gun }), sb.from('tup_elle').select('boy, kalem, adet').eq('gun', gun).not('adet', 'is', null), sb.rpc('tup_dolum', { p_gun: gun }),
    ])
    const e = k.error ?? d.error ?? g.error ?? p.error ?? o.error ?? e2.error ?? dm.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const dolumlar = (dm.data ?? []) as Dolum[]
    const ozet = (o.data ?? []) as Ozet[]
    const ham = (k.data ?? []) as Kontrol[], depolar = (d.data ?? []) as Depo[]
    setHata('')
    setYazi({})
    setVeri({
      elle: Object.fromEntries((e2.data ?? []).map((x) => [`${x.boy}|${x.kalem}`, x.adet as number])),
      l: ham.filter((x) => x.tup).map((x) => cevir(x, ozet.find((y) => y.depo_id === x.depo_id && y.urun_id === x.urun_id), dolumlar.find((y) => y.depo_id === x.depo_id && y.urun_id === x.urun_id))), diger: ham.filter((x) => !x.tup && x.satis),
      depolar: [...depolar].sort((a, b) => Number(b.tur === 'ana') - Number(a.tur === 'ana') || a.id - b.id), gonderen: new Set((g.data ?? []).map((x) => x.depo_id as number)),
      beklenen: new Set((p.data ?? []).flatMap((x) => (x.depo_id && !depolar.some((y) => y.id === x.depo_id && y.ana_depo) ? [x.depo_id as number] : []))),
    })
  }, [gun])
  useEffect(() => { setVeri(null); setKayit(null); void yukle() }, [yukle])

  const ust = !disGun && (
    <>
      <h1 className="k-baslik">Günlük Tüp Hesabı</h1>
      <div className="th-arac">
        <button className="k-btn beyaz" onClick={() => setIcGun(new Date(+new Date(gun) - 864e5).toISOString().slice(0, 10))} aria-label="Önceki gün">‹</button>
        <input className="k-kutu" type="date" value={gun} max={bugunIst()} onChange={(e) => e.target.value && setIcGun(e.target.value)} aria-label="Tarih" />
        <button className="k-btn beyaz" disabled={gun >= bugunIst()} onClick={() => setIcGun(new Date(+new Date(gun) + 864e5).toISOString().slice(0, 10))} aria-label="Sonraki gün">›</button>
        <button className="k-btn mavi" onClick={() => void yukle()}>Yenile</button>
      </div>
    </>
  )
  const kap = (ic: ReactNode) => (disGun ? <div className="th">{ic}</div> : <main className="klasik">{ust}<div className="th" style={{ padding: '10px 16px 24px' }}>{ic}</div></main>)
  if (hata) return kap(<div className="k-mesaj hata">{hata}</div>)
  if (!veri) return kap(<p>Yükleniyor…</p>)

  const { l, depolar, gonderen } = veri, h = l.filter((x) => x.hesapta)
  const tup = (x: Satir) => x.boy !== 'DAM' // toplamlar damacanasız
  const ana = depolar.filter((d) => d.ana_depo)
  // anaHep: ana depo ve araçları henüz kaydı olmasa da listelenir
  const depoda = (s: Satir[], anaHep = false, arac = anaAcik): Birim[] => {
    const var_ = depolar.filter((d) => s.some((x) => x.depo_id === d.id)), a = anaHep ? ana : var_.filter((d) => d.ana_depo)
    return [...(a.length ? [{ ad: 'ANA DEPO TOPLAMI', ids: a.map((d) => d.id) }, ...(arac ? a.map((d) => ({ ad: d.tur === 'ana' ? `${d.ad} (araç dışı)` : d.ad, ids: [d.id], alt: true })) : [])] : []), ...var_.filter((d) => !d.ana_depo).map((d) => ({ ad: d.ad, ids: [d.id] }))]
  }
  // Ana depo ve araçları sayım beklemez, mevcutları fişlerle yürür; yalnız açılışı girilmemiş olan yazılır
  const acilissiz = (id: number) => !gonderen.has(id) && !l.some((x) => x.depo_id === id && x.devir_gun)
  const sayim = (b: Birim) => {
    const a = b.ids.filter((i) => ana.some((d) => d.id === i)), n = a.filter(acilissiz).length
    return a.length ? (!n ? undefined : b.ids.length > 1 ? `${n} tanesinin açılış fişi yok` : 'açılış fişi yok') : gonderen.has(b.ids[0]) ? undefined : 'sayım yok'
  }
  const eksikSayim = depolar.filter((d) => veri.beklenen.has(d.id) && !gonderen.has(d.id))
  const ilkler = depolar.filter((d) => !d.ana_depo && gonderen.has(d.id) && l.some((x) => x.depo_id === d.id && x.hesapta) && !l.some((x) => x.depo_id === d.id && x.devir_gun))
  const dun = new Date(+new Date(gun) - 864e5).toISOString().slice(0, 10)
  const eskiler = depolar.filter((d) => !d.ana_depo).flatMap((d) => { const g = l.filter((x) => x.depo_id === d.id && x.devir_gun).map((x) => x.devir_gun!).sort().pop(); return g && g !== dun ? [`${d.ad} (${tarih(g)})`] : [] })

  const doluSira: Sira[] = [
    { ad: 'Devir dolu', f: (s) => topla(s, (x) => x.devirD) },
    { ad: 'Dolum (alış faturası)', f: (s) => topla(s, (x) => x.dolum), tip: 'isaret' },
    ...(h.some((x) => x.netD - x.taD + x.tvD - x.dolum) ? [{ ad: 'İade, arızalı ve transfer', f: (s) => topla(s, (x) => x.netD - x.taD + x.tvD - x.dolum), tip: 'isaret' } as Sira] : []),
    ...(h.some((x) => x.taD || x.tvD) ? [{ ad: 'Takas (dolu): alınan − verilen', f: (s) => topla(s, (x) => x.taD - x.tvD), tip: 'isaret' } as Sira] : []),
    { ad: 'Devir toplam', f: (s) => topla(s, (x) => x.devirD + x.netD), tip: 'ara' },
    ...depoda(h, true).map((d): Sira => ({ ad: d.ad, alt: d.alt, l: h.filter((x) => d.ids.includes(x.depo_id)), f: (s) => topla(s, (x) => x.dolu), not: sayim(d) })),
    { ad: 'Mevcut dolu', f: (s) => topla(s, (x) => x.dolu), tip: 'ara' },
    { ad: 'SATIŞ (sayıma göre)', f: (s) => topla(s, (x) => x.devirD + x.netD - x.dolu), tip: 'vurgu' },
    { ad: 'Satış (teslim edilen sipariş)', f: (s) => topla(s, (x) => x.satis) },
    { ad: 'DOLU FARKI', f: (s) => topla(s, (x) => x.farkD), tip: 'fark' },
  ]
  const satisSira: Sira[] = [
    ...depoda(l.filter((x) => x.satis)).map((d): Sira => ({ ad: d.ad, alt: d.alt, l: l.filter((x) => d.ids.includes(x.depo_id)), f: (s) => topla(s, (x) => x.satis) })),
    { ad: 'TOPLAM SATIŞ', l, f: (s) => topla(s, (x) => x.satis), tip: 'vurgu' },
  ]
  const kalanHareket = (x: Satir) => x.netD - x.arizali + x.netB - x.taD + x.tvD - x.taB + x.tvB - x.dolum + x.bosGiden
  // Açılışı girilmemiş depoya yapılan dolum hesaba giremez, kullanıcı nedenini görsün
  const girmeyen = depolar.filter((d) => !d.ana_depo).map((d) => ({ ad: d.ad, n: topla(l.filter((x) => x.depo_id === d.id && !x.hesapta), (x) => x.dolum) })).filter((x) => x.n)
  const bosSira: Sira[] = [
    ...depoda(h.filter((x) => x.bos), true, false).map((d): Sira => ({ ad: d.ad, alt: d.alt, l: h.filter((x) => d.ids.includes(x.depo_id)), f: (s) => topla(s, (x) => x.bos), not: sayim(d) })),
    { ad: 'TOPLAM BOŞ', f: (s) => topla(s, (x) => x.bos), tip: 'vurgu' },
  ]
  // Elle yazılan adet programın bulduğunun yerine geçer; aradaki fark olması gerekeni ve toplam farkı değiştirir
  const oto = (b: string, kalem: Kalem) => topla(h.filter((x) => x.boy === b), KALEMLER.find((k) => k[0] === kalem)![3])
  const adet = (b: string, kalem: Kalem) => { const a = `${b}|${kalem}`; return (yazi[a] != null ? (yazi[a].trim() ? hesapla(yazi[a]) : null) : veri.elle[a]) ?? oto(b, kalem) }
  const farkT: Hucre = (s, boylar) => topla(s, (x) => x.farkT) - boylar.reduce((t, b) => t + KALEMLER.reduce((u, [k, , yon]) => u + yon * (adet(b, k) - oto(b, k)), 0), 0)
  const TUP_BOY = BOYLAR.filter((b) => b !== 'DAM')
  const elleYazilir = gun <= bugunIst() && gun >= bugunIst(31)
  const yanlis = Object.values(yazi).some((v) => { const n = v.trim() ? hesapla(v) : 0; return n == null || n < 0 })
  const elleKaydet = async () => {
    setBekle(true); setKayit(null)
    const { error } = await sb.rpc('tup_elle_kaydet', { p_gun: gun, p: Object.entries(yazi).map(([a, v]) => { const [boy, kalem] = a.split('|'); return { boy, kalem, adet: v.trim() ? hesapla(v) : null } }) })
    setBekle(false)
    if (error) { hataKaydet(error); setKayit(['hata', hataMetni(error)]); return }
    setKayit(['tamam', '✓ Adetler kaydedildi.']); void yukle()
  }
  const elleKutu = (b: string, kalem: Kalem, ad: string) => {
    const a = `${b}|${kalem}`, o = oto(b, kalem), v = yazi[a] ?? (veri.elle[a] != null ? String(veri.elle[a]) : '')
    return <input className={`k-kutu th-elle${v.trim() ? ' yazili' : ''}`} style={v.length > 3 ? { width: `${v.length + 2}ch` } : undefined /* kare; 12+5+8 gibi toplam yazılınca genişler */} inputMode="numeric" aria-label={`${BOY_AD[b]} ${ad}`} placeholder={o ? String(o) : ''} title={v.trim() && o ? `Programın bulduğu: ${o}` : undefined} value={v} onFocus={(e) => e.target.select()}
      onChange={(e) => { setKayit(null); setYazi((x) => ({ ...x, [a]: e.target.value })) }}
      onKeyDown={(e) => { // Excel'deki gibi: oklar komşu kutuya, Enter alta iner; sütun bitince yandaki sütunun başına geçer, en sonda Kaydet'e gelir
        const t = [...document.querySelectorAll<HTMLInputElement>('.th-elle')], n = BOYLAR.length, i = t.indexOf(e.currentTarget)
        const y = e.key === 'ArrowUp' ? i - n : e.key === 'ArrowDown' ? i + n : e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowRight' ? i + 1 : e.key === 'Enter' ? (i + n < t.length ? i + n : (i % n) + 1) : null
        if (y == null) return
        e.preventDefault()
        if (e.key === 'Enter' && i === t.length - 1) document.querySelector<HTMLButtonElement>('.th-kaydet button')?.focus(); else t[y]?.focus()
      }} />
  }
  // Dolu-Boş Excel'indeki genel kontrol: dünkü toplam + günün hareketleri = olması gereken; sayılanla karşılaştırılır
  const ozetSira: Sira[] = [
    { ad: 'Dünkü toplam (dolu + boş)', f: (s) => topla(s, (x) => x.devirD + x.devirB) },
    { ad: 'Dolum (alış faturası)', f: (s) => topla(s, (x) => x.dolum), tip: 'isaret' },
    { ad: 'Doluma giden boş', f: (s) => -topla(s, (x) => x.bosGiden), tip: 'isaret' },
    ...(h.some(kalanHareket) ? [{ ad: 'Taşandepo düzeltmesi ve iade', f: (s) => topla(s, kalanHareket), tip: 'isaret' } as Sira] : []),
    ...KALEMLER.map(([kalem, ad, yon]): Sira => ({ ad, kalem, f: (_s, b) => yon * b.reduce((t, x) => t + adet(x, kalem), 0), tip: 'isaret' })),
    { ad: 'OLMASI GEREKEN', f: (s, b) => topla(s, (x) => x.dolu + x.bos) - farkT(s, b), tip: 'vurgu' },
    { ad: 'Mevcut dolu', f: (s) => topla(s, (x) => x.dolu) },
    { ad: 'Mevcut boş', f: (s) => topla(s, (x) => x.bos) },
    { ad: 'MEVCUT TOPLAM', f: (s) => topla(s, (x) => x.dolu + x.bos), tip: 'vurgu' },
    { ad: 'FARK', f: farkT, tip: 'fark' },
  ]
  // Az satılan tüplerin sütunu yalnız adedi varsa görünür
  const turler = TURLER.filter((c) => !/İZO|PRO|PR|Marin/.test(c) || l.some((x) => x.tur === c && (x.dolu || x.satis || x.devirD || x.netD)))
  const tablo = (baslik: string, sutun: readonly string[], ad: Record<string, string>, alan: 'tur' | 'boy', sira: Sira[]) => (
    <div className="th-kay"><table className="th-tablo">
      <thead><tr><th>{baslik}</th>{sutun.map((c) => <th key={c} className={c === 'DAM' ? 'dam' : undefined}>{ad[c]}</th>)}<th>TÜP TOPLAM</th></tr></thead>
      <tbody>{sira.map((r) => {
        const s = r.l ?? h, yaz = (n: number) => (r.tip === 'fark' ? <FarkH n={n} /> : r.tip === 'isaret' ? isaretli(n) : bosSifir(n))
        return <tr key={r.ad} className={r.alt ? 'th-grup' : r.tip}><td>{r.ad}{r.not && <small> ({r.not})</small>}</td>{sutun.map((c) => <td key={c} className={c === 'DAM' ? 'dam' : undefined}>{r.kalem && elleYazilir ? elleKutu(c, r.kalem, r.ad) : yaz(r.f(s.filter((x) => x[alan] === c), [c]))}</td>)}<td><b>{yaz(r.f(s.filter(tup), TUP_BOY))}</b></td></tr>
      })}</tbody>
    </table></div>
  )
  // Depo depo tutmayan kalemler
  const depoFark = depoda(h).map((d) => {
    const s = h.filter((x) => d.ids.includes(x.depo_id))
    const kalem = (sutun: readonly string[], ad: Record<string, string>, alan: 'tur' | 'boy', f: (x: Satir) => number) => sutun.flatMap((c) => { const n = topla(s.filter((x) => x[alan] === c), f); return n ? [{ ad: ad[c].toLocaleLowerCase('tr-TR'), n }] : [] })
    return { d, dolu: kalem(TURLER, TUR_AD, 'tur', (x) => x.farkD), toplam: kalem(BOYLAR, BOY_AD, 'boy', (x) => x.farkT) }
  })
  const kalemler = (k: { ad: string; n: number }[]) => (k.length ? k.map((x, i) => <span key={x.ad}>{i > 0 && ' · '}{x.ad}: <FarkH n={x.n} /></span>) : <FarkH n={0} />)
  const tf = h.filter(tup), fD = topla(tf, (x) => x.farkD), fT = farkT(tf, TUP_BOY)

  const excel = () => {
    const blok = (baslik: string, sutun: readonly string[], ad: Record<string, string>, alan: 'tur' | 'boy', sira: Sira[]) => [
      [baslik, ...sutun.map((c) => ad[c]), 'TÜP TOPLAM'],
      ...sira.map((r) => { const s = r.l ?? h; return [r.ad, ...sutun.map((c) => r.f(s.filter((x) => x[alan] === c), [c])), r.f(s.filter(tup), TUP_BOY)] }), [''],
    ]
    const yaz = (k: { ad: string; n: number }[]) => k.map((x) => `${x.ad}: ${farkYaz(x.n)}`).join(', ') || 'Tam'
    void tabloExcel(`tup-hesabi-${gun}`, `Günlük tüp hesabı · ${tarih(gun)} · farkta eksi = eksik`, Array(12).fill(''), [
      ...blok('GENEL KONTROL', BOYLAR, BOY_AD, 'boy', ozetSira), ...blok('DOLU HESABI', turler, TUR_AD, 'tur', doluSira), ...blok('BOŞLAR', BOYLAR, BOY_AD, 'boy', bosSira), ...blok('SATIŞ ADETLERİ', turler, TUR_AD, 'tur', satisSira),
      ...(veri.diger.length ? [['DİĞER ÜRÜN SATIŞI', 'Adet'], ...digerler.map(([a, n]) => [a, n]), ['']] : []),
      ['DEPO FARKLARI', 'Dolu', 'Dolu + boş'], ...depoFark.map((x) => [x.d.ad, yaz(x.dolu), yaz(x.toplam)]), [''], ['TOPLAM FARK · dolu', fD], ['TOPLAM FARK · dolu + boş', fT],
    ])
  }
  const digerler = [...veri.diger.reduce((m, x) => m.set(x.urun, (m.get(x.urun) ?? 0) + x.satis), new Map<string, number>())]

  const notlar = [
    eksikSayim.length && `Sayım göndermeyen: ${eksikSayim.map((d) => d.ad).join(', ')}. Önceki sayımı olan depo, olması gereken adediyle hesaba katıldı.`,
    ilkler.length && `İlk sayımı yapılan: ${ilkler.map((d) => d.ad).join(', ')}. Bu depolarda fark bir sonraki sayımda çıkar.`,
    eskiler.length && `Önceki sayımı dünden eski olan: ${eskiler.join(', ')}. Bu depolarda satış ve hareketler o günden beri toplanır.`,
  ].filter((x): x is string => !!x)
  const bolum = (k: string, ic: ReactNode) => <section className={sekme === k ? undefined : 'th-gizli'}>{ic}</section> // yazdırınca hepsi çıkar
  return kap(
    <>
      <div className="th-bas"><b>{tarih(gun)}</b><button className="k-btn yesil" onClick={excel}>Excel</button><button className="k-btn beyaz" onClick={() => print()}>Yazdır</button></div>
      <div className="th-kutular">
        {BOYLAR.filter((b) => b !== 'DAM').map((b) => { const s = h.filter((x) => x.boy === b), n = farkT(s, [b]); return <div key={b} className={!s.length && !n ? 'bos' : n < 0 ? 'eksik' : n > 0 ? 'fazla' : 'tam'}><span>{BOY_AD[b]}</span><b>{s.length || n ? farkYaz(n) : '—'}</b></div> })}
        <div className={!tf.length ? 'bos' : fT < 0 ? 'eksik' : fT > 0 ? 'fazla' : 'tam'}><span>TOPLAM FARK</span><b>{tf.length ? farkYaz(fT) : 'Sayım yok'}</b></div>
      </div>
      {girmeyen.length > 0 && <div className="th-not"><b>{girmeyen.map((x) => `${x.ad}: ${x.n} dolum`).join(', ')}</b> hesaba katılmadı, çünkü bu deponun açılış fişi yok. <b>Depo → Depo Açılış Fişi</b>'nden girince kendiliğinden eklenir.</div>}
      {notlar.length > 0 && <details className="th-not"><summary>{[eksikSayim.length && `${eksikSayim.length} depo sayım göndermedi`, ilkler.length && `${ilkler.length} depoda ilk sayım`, eskiler.length && `${eskiler.length} depoda eski sayım`].filter(Boolean).join(' · ')}</summary>{notlar.map((x) => <p key={x}>{x}</p>)}</details>}
      <div className="k-sekmeler th-sekme">
        {SEKMELER.map(([k, ad]) => <button key={k} className={sekme === k ? 'acik' : ''} onClick={() => setSekme(k)}>{ad}</button>)}
        {(sekme === 'dolu' || sekme === 'fark') && <button className="k-btn beyaz th-arac-dugme" onClick={() => setAnaAcik((a) => !a)}>{anaAcik ? 'Ana Depoyu Topla' : 'Ana Depoyu Araç Araç Göster'}</button>}
      </div>
      {bolum('ozet', <>{tablo('GENEL KONTROL', BOYLAR, BOY_AD, 'boy', ozetSira)}
        {elleYazilir && <div className="th-kaydet">
          <span>Takas, depozit ve emanet adetlerini elle yazabilirsiniz. Kutudaki soluk rakam programın bulduğudur; yazdığınız onun yerine geçer. Enter alta iner, oklarla gezilir.</span>
          {kayit && <b className={kayit[0] === 'hata' ? 'th-eksik' : 'th-tam'} role="status">{kayit[1]}</b>}
          <button className="k-btn yesil" disabled={bekle || yanlis || !Object.keys(yazi).length} onClick={elleKaydet}>✓ {bekle ? 'Kaydediliyor…' : 'Kaydet'}</button></div>}</>)}
      {bolum('dolu', tablo('DOLU HESABI', turler, TUR_AD, 'tur', doluSira))}
      {bolum('bos', tablo('BOŞLAR', BOYLAR, BOY_AD, 'boy', bosSira))}
      {bolum('satis', <>{tablo('SATIŞ ADETLERİ', turler, TUR_AD, 'tur', satisSira)}{digerler.length > 0 && <p className="th-diger"><b>Diğer ürün satışı:</b> {digerler.map(([a, n]) => `${a}: ${n}`).join(' · ')}</p>}</>)}
      {bolum('fark', depoFark.length ? <div className="th-kay"><table className="th-tablo sol">
        <thead><tr><th>DEPO FARKLARI</th><th>DOLU</th><th>DOLU + BOŞ</th></tr></thead>
        <tbody>{depoFark.map((x) => <tr key={x.d.ad} className={x.d.alt ? 'th-grup' : undefined}><td>{x.d.ad}</td><td>{kalemler(x.dolu)}</td><td>{kalemler(x.toplam)}</td></tr>)}</tbody>
      </table></div> : <p>Henüz sayım yok.</p>)}
    </>,
  )
}
