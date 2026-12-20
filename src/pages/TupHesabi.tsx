import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import type { Kontrol } from '../components/DepoKontrol'
import { boy, kisaAd } from '../lib/tup'
import './klasik.css'
import './tupHesabi.css'

// Dolu-Boş Excel'indeki günlük düzen: devir, dolum, depolardaki dolular, satış, boşlar, genel kontrol; en altta toplam fark
export const TURLER = ['2', 'Uzun', '12 İZO', 'Şiş.', '24', '24 PRO', '45', 'PR', '2 Marin', 'DAM'] as const
export const TUR_AD: Record<string, string> = { 2: '2 KG', '2 Marin': '2 MARİN', Uzun: '12 UZUN', '12 İZO': '12 İZOMAX', 'Şiş.': '12 ŞİŞMAN', 24: '24 KG', '24 PRO': '24 PROMAX', 45: '45 SANAYİ', PR: '45 PROPAN', DAM: 'DAMACANA' }
export const BOYLAR = ['2', '12', '24', '45', 'DAM'] as const
export const BOY_AD: Record<string, string> = { 2: '2 KG', 12: '12 KG', 24: '24 KG', 45: '45 KG', DAM: 'DAMACANA' }
const bugunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)

type Ozet = { depo_id: number; urun_id: number; depozit_iade: number; takas_verilen_dolu: number; takas_verilen_bos: number; takas_alinan_dolu: number; takas_alinan_bos: number }
type Satir = Kontrol & { iade: number; tvD: number; tvB: number; taD: number; taB: number; tur: string; boy: string; hesapta: boolean; devirD: number; devirB: number; netD: number; netB: number; dolu: number; bos: number; farkD: number; farkT: number }
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }
type Birim = { ad: string; ids: number[]; alt?: boolean } // ana depo ve araçları tek birim

function cevir(k: Kontrol, o?: Ozet): Satir {
  const netD = k.giren_dolu - k.cikan_dolu + k.arizali, netB = k.giren_bos - k.cikan_bos
  const ilk = !k.devir_gun, hesapta = !ilk || k.beyan_dolu != null || k.beyan_bos != null
  // Sayılmayan yerde olması gereken adet geçerli; ilk sayımda devir, sayımdan geriye doğru bulunur (fark çıkmaz)
  const dolu = k.beyan_dolu ?? k.olmali_dolu ?? 0, bos = k.beyan_bos ?? k.olmali_bos ?? 0
  const devirD = k.onceki_dolu ?? dolu - netD + k.satis, devirB = k.onceki_bos ?? bos - netB - k.bos_alinan - k.emanet_iade
  return { ...k, iade: o?.depozit_iade ?? 0, tvD: o?.takas_verilen_dolu ?? 0, tvB: o?.takas_verilen_bos ?? 0, taD: o?.takas_alinan_dolu ?? 0, taB: o?.takas_alinan_bos ?? 0, tur: kisaAd(k.urun), boy: boy(k.urun), hesapta, devirD, devirB, netD, netB, dolu, bos, farkD: ilk ? 0 : dolu - k.olmali_dolu!, farkT: ilk ? 0 : dolu + bos - k.olmali_dolu! - k.olmali_bos! }
}
const topla = (l: Satir[], f: (x: Satir) => number) => l.reduce((t, x) => t + f(x), 0)
const bosSifir = (n: number) => (n ? n.toLocaleString('tr-TR') : '')
const isaretli = (n: number) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('tr-TR')}` : '')
const FarkH = ({ n }: { n: number }) => <span className={n < 0 ? 'th-eksik' : n > 0 ? 'th-fazla' : 'th-tam'}>{n === 0 ? 'Tam' : `${Math.abs(n)} ${n < 0 ? 'eksik' : 'fazla'}`}</span>
const farkYaz = (n: number) => (n === 0 ? 'Tam' : `${Math.abs(n)} ${n < 0 ? 'eksik' : 'fazla'}`)

const SEKMELER = [['ozet', 'GENEL KONTROL'], ['dolu', 'DOLULAR'], ['bos', 'BOŞLAR'], ['satis', 'SATIŞ'], ['fark', 'DEPO FARKLARI']] as const

type Hucre = (l: Satir[]) => number
type Sira = { ad: string; f: Hucre; l?: Satir[]; tip?: 'ara' | 'fark' | 'vurgu' | 'isaret'; not?: string; alt?: boolean }

export default function TupHesabi({ gun: disGun }: { gun?: string }) {
  const [icGun, setIcGun] = useState(bugunIst())
  const gun = disGun ?? icGun
  const [veri, setVeri] = useState<{ l: Satir[]; diger: Kontrol[]; depolar: Depo[]; gonderen: Set<number>; beklenen: Set<number> } | null>(null)
  const [hata, setHata] = useState('')
  const [anaAcik, setAnaAcik] = useState(false)
  const [sekme, setSekme] = useState<string>('ozet')
  const yukle = useCallback(async () => {
    const [k, d, g, p, o] = await Promise.all([
      sb.rpc('depo_kontrol', { p_gun: gun }), sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).order('id'),
      sb.from('depo_sayim_gonderim').select('depo_id').eq('gun', gun), sb.from('plasiyer').select('depo_id').eq('aktif', true),
      sb.rpc('tup_hareket_ozeti', { p_gun: gun }),
    ])
    const e = k.error ?? d.error ?? g.error ?? p.error ?? o.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const ozet = (o.data ?? []) as Ozet[]
    const ham = (k.data ?? []) as Kontrol[], depolar = (d.data ?? []) as Depo[]
    setHata('')
    setVeri({
      l: ham.filter((x) => x.tup).map((x) => cevir(x, ozet.find((y) => y.depo_id === x.depo_id && y.urun_id === x.urun_id))), diger: ham.filter((x) => !x.tup && x.satis),
      depolar: [...depolar].sort((a, b) => Number(b.tur === 'ana') - Number(a.tur === 'ana') || a.id - b.id), gonderen: new Set((g.data ?? []).map((x) => x.depo_id as number)),
      beklenen: new Set([...depolar.filter((x) => x.ana_depo).map((x) => x.id), ...(p.data ?? []).flatMap((x) => (x.depo_id ? [x.depo_id as number] : []))]),
    })
  }, [gun])
  useEffect(() => { setVeri(null); void yukle() }, [yukle])

  const ust = !disGun && (
    <>
      <h1 className="k-baslik">GÜNLÜK TÜP HESABI</h1>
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
  const depoda = (s: Satir[], anaHep = false): Birim[] => {
    const var_ = depolar.filter((d) => s.some((x) => x.depo_id === d.id)), a = anaHep ? ana : var_.filter((d) => d.ana_depo)
    return [...(a.length ? [{ ad: 'ANA DEPO TOPLAMI', ids: a.map((d) => d.id) }, ...(anaAcik ? a.map((d) => ({ ad: d.tur === 'ana' ? `${d.ad} (araç dışı)` : d.ad, ids: [d.id], alt: true })) : [])] : []), ...var_.filter((d) => !d.ana_depo).map((d) => ({ ad: d.ad, ids: [d.id] }))]
  }
  const sayim = (b: Birim) => { const n = b.ids.filter((i) => gonderen.has(i)).length; return b.ids.length > 1 ? (n < ana.length ? `${n} / ${ana.length} sayıldı` : undefined) : n ? undefined : 'sayım yok' }
  const eksikSayim = depolar.filter((d) => veri.beklenen.has(d.id) && !gonderen.has(d.id))
  const ilkler = depolar.filter((d) => gonderen.has(d.id) && l.some((x) => x.depo_id === d.id && x.hesapta) && !l.some((x) => x.depo_id === d.id && x.devir_gun))
  const dun = new Date(+new Date(gun) - 864e5).toISOString().slice(0, 10)
  const eskiler = depolar.flatMap((d) => { const g = l.filter((x) => x.depo_id === d.id && x.devir_gun).map((x) => x.devir_gun!).sort().pop(); return g && g !== dun ? [`${d.ad} (${tarih(g)})`] : [] })

  const doluSira: Sira[] = [
    { ad: 'Devir dolu', f: (s) => topla(s, (x) => x.devirD) },
    { ad: '+ Dolum, iade ve arızalı alınan', f: (s) => topla(s, (x) => x.netD - x.taD + x.tvD), tip: 'isaret' },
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
  const bosSira: Sira[] = [
    ...depoda(h.filter((x) => x.bos), true).map((d): Sira => ({ ad: d.ad, alt: d.alt, l: h.filter((x) => d.ids.includes(x.depo_id)), f: (s) => topla(s, (x) => x.bos), not: sayim(d) })),
    { ad: 'TOPLAM BOŞ', f: (s) => topla(s, (x) => x.bos), tip: 'vurgu' },
  ]
  // Dolu-Boş Excel'indeki genel kontrol: dünkü toplam + günün hareketleri = olması gereken; sayılanla karşılaştırılır
  const ozetSira: Sira[] = [
    { ad: 'Dünkü toplam (dolu + boş)', f: (s) => topla(s, (x) => x.devirD + x.devirB) },
    { ad: 'Dolum ve iade', f: (s) => topla(s, (x) => x.netD - x.arizali + x.netB - x.taD + x.tvD - x.taB + x.tvB), tip: 'isaret' },
    { ad: 'Takas giden', f: (s) => -topla(s, (x) => x.tvD + x.tvB), tip: 'isaret' },
    { ad: 'Takas gelen', f: (s) => topla(s, (x) => x.taD + x.taB), tip: 'isaret' },
    { ad: 'Depozit', f: (s) => -topla(s, (x) => x.depozitli + x.iade), tip: 'isaret' },
    { ad: 'Depozit iade', f: (s) => topla(s, (x) => x.iade), tip: 'isaret' },
    { ad: 'Emanet kalan', f: (s) => -topla(s, (x) => x.emanet), tip: 'isaret' },
    { ad: 'Emanet gelen', f: (s) => topla(s, (x) => x.emanet_iade), tip: 'isaret' },
    { ad: 'OLMASI GEREKEN', f: (s) => topla(s, (x) => x.dolu + x.bos - x.farkT), tip: 'vurgu' },
    { ad: 'Mevcut dolu', f: (s) => topla(s, (x) => x.dolu) },
    { ad: 'Mevcut boş', f: (s) => topla(s, (x) => x.bos) },
    { ad: 'MEVCUT TOPLAM', f: (s) => topla(s, (x) => x.dolu + x.bos), tip: 'vurgu' },
    { ad: 'FARK', f: (s) => topla(s, (x) => x.farkT), tip: 'fark' },
  ]
  // Az satılan tüplerin sütunu yalnız adedi varsa görünür
  const turler = TURLER.filter((c) => !/İZO|PRO|PR|Marin/.test(c) || l.some((x) => x.tur === c && (x.dolu || x.satis || x.devirD || x.netD)))
  const tablo = (baslik: string, sutun: readonly string[], ad: Record<string, string>, alan: 'tur' | 'boy', sira: Sira[]) => (
    <div className="th-kay"><table className="th-tablo">
      <thead><tr><th>{baslik}</th>{sutun.map((c) => <th key={c} className={c === 'DAM' ? 'dam' : undefined}>{ad[c]}</th>)}<th>TÜP TOPLAM</th></tr></thead>
      <tbody>{sira.map((r) => {
        const s = r.l ?? h, yaz = (n: number) => (r.tip === 'fark' ? <FarkH n={n} /> : r.tip === 'isaret' ? isaretli(n) : bosSifir(n))
        return <tr key={r.ad} className={r.alt ? 'th-grup' : r.tip}><td>{r.ad}{r.not && <small> ({r.not})</small>}</td>{sutun.map((c) => <td key={c} className={c === 'DAM' ? 'dam' : undefined}>{yaz(r.f(s.filter((x) => x[alan] === c)))}</td>)}<td><b>{yaz(r.f(s.filter(tup)))}</b></td></tr>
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
  const tf = h.filter(tup), fD = topla(tf, (x) => x.farkD), fT = topla(tf, (x) => x.farkT)

  const excel = () => {
    const blok = (baslik: string, sutun: readonly string[], ad: Record<string, string>, alan: 'tur' | 'boy', sira: Sira[]) => [
      [baslik, ...sutun.map((c) => ad[c]), 'TÜP TOPLAM'],
      ...sira.map((r) => { const s = r.l ?? h; return [r.ad, ...sutun.map((c) => r.f(s.filter((x) => x[alan] === c))), r.f(s.filter(tup))] }), [''],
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
        {BOYLAR.filter((b) => b !== 'DAM').map((b) => { const s = h.filter((x) => x.boy === b), n = topla(s, (x) => x.farkT); return <div key={b} className={!s.length ? 'bos' : n < 0 ? 'eksik' : n > 0 ? 'fazla' : 'tam'}><span>{BOY_AD[b]}</span><b>{s.length ? farkYaz(n) : '—'}</b></div> })}
        <div className={!tf.length ? 'bos' : fT < 0 ? 'eksik' : fT > 0 ? 'fazla' : 'tam'}><span>TOPLAM FARK</span><b>{tf.length ? farkYaz(fT) : 'Sayım yok'}</b></div>
      </div>
      {notlar.length > 0 && <details className="th-not"><summary>{[eksikSayim.length && `${eksikSayim.length} depo sayım göndermedi`, ilkler.length && `${ilkler.length} depoda ilk sayım`, eskiler.length && `${eskiler.length} depoda eski sayım`].filter(Boolean).join(' · ')}</summary>{notlar.map((x) => <p key={x}>{x}</p>)}</details>}
      <div className="k-sekmeler th-sekme">
        {SEKMELER.map(([k, ad]) => <button key={k} className={sekme === k ? 'acik' : ''} onClick={() => setSekme(k)}>{ad}</button>)}
        {(sekme === 'dolu' || sekme === 'bos' || sekme === 'fark') && <button className="k-btn beyaz th-arac-dugme" onClick={() => setAnaAcik((a) => !a)}>{anaAcik ? 'Ana depoyu topla' : 'Ana depoyu araç araç göster'}</button>}
      </div>
      {bolum('ozet', tablo('GENEL KONTROL', BOYLAR, BOY_AD, 'boy', ozetSira))}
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
