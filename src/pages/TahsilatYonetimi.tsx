import { bankaBos, bankaUyar } from '../lib/bankaUyari'
import { benzerSor, istekBitti, istekNo } from '../lib/istek'
import { bankali, yontemCoz } from '../lib/avans'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { aramaMetni, adSoyad, hataMetni, saat, sayiOku, tarih, telefonGoster, tl } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import './klasik.css'

type Kisi = { ad: string | null; soyad: string | null; unvan: string | null }
type T = {
  id: number; zaman: string; tutar: number; yontem: string; durum: string; aciklama: string | null; makbuz_no: string | null; vade: string | null
  musteri_id: number | null; plasiyer_id: number | null; pos_id: number | null; siparis_id: number | null
  musteri: (Kisi & { mava_kodu: string | null }) | null; plasiyer: { ad: string } | null; pos: { ad: string } | null; siparis: { fis_no: number; durum: string } | null
}
type Ad = { id: number; ad: string }
type Kolon = { k: string; ad: string; sag?: boolean; deger: (x: T) => string; sira?: (x: T) => number }

const YONTEM: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', avans: 'Avans', havale: 'Banka', cek: 'Çek Senet', indirim: 'İndirim', iade: 'Nakit İade' }
const DURUM: Record<string, string> = { islemde: 'İşlemde', silindi: 'Silindi' }
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const gunu = (z: string) => new Date(new Date(z).getTime() + 3 * 3600e3).toISOString().slice(0, 10)
const kucuk = (s: string) => s.toLocaleLowerCase('tr-TR')
const buyuk = (a: string) => a.toLocaleUpperCase('tr-TR')
const SECIM = 'id, zaman, tutar, yontem, avans, durum, aciklama, makbuz_no, vade, musteri_id, plasiyer_id, pos_id, siparis_id, musteri:musteri_id(ad, soyad, unvan, mava_kodu), plasiyer:plasiyer_id(ad), pos:pos_id(ad), siparis:siparis_id(fis_no, durum)'
const SAYFA = 1000
const MERKEZ = 'Merkez / ofis'

const KOLONLAR: Kolon[] = [
  { k: 'tarih', ad: 'TARİH', deger: (x) => `${tarih(x.zaman)} ${saat(x.zaman)}`, sira: (x) => +new Date(x.zaman) },
  { k: 'musteri', ad: 'MÜŞTERİ ADI', deger: (x) => (x.musteri ? adSoyad(x.musteri) : '') },
  { k: 'yapan', ad: 'TAHSİLAT YAPAN', deger: (x) => buyuk(x.plasiyer?.ad ?? MERKEZ) },
  { k: 'tip', ad: 'ÖDEME ŞEKLİ', deger: (x) => YONTEM[x.yontem] ?? x.yontem },
  { k: 'banka', ad: 'BANKA / VADE', deger: (x) => x.pos?.ad ?? (x.vade ? tarih(x.vade) : '') },
  { k: 'tutar', ad: 'TUTAR', sag: true, deger: (x) => tl(x.tutar), sira: (x) => Number(x.tutar) },
  { k: 'tur', ad: 'TÜR', deger: (x) => (x.siparis_id ? 'Teslimde' : 'Cariden') },
  { k: 'aciklama', ad: 'AÇIKLAMA', deger: (x) => (x.aciklama ?? '').replace(/\s*·?\s*fiş \d+/i, '') },
  { k: 'durum', ad: 'DURUM', deger: (x) => DURUM[x.durum] ?? x.durum },
]

// Bu sütunlar yazarak değil listeden seçilerek süzülür (birebir eşleşir)
const LISTEDEN = ['tip', 'banka']

function useListeler() {
  const [plasiyerler, setPlasiyerler] = useState<Ad[]>([])
  const [poslar, setPoslar] = useState<Ad[]>([])
  useEffect(() => {
    sb.from('plasiyer').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setPlasiyerler((data ?? []).map((x) => ({ ...x, ad: buyuk(x.ad) }))))
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
  }, [])
  return { plasiyerler, poslar }
}

// Başka sayfadan seçili müşteriye tahsilat girmek için. siparis verilirse (Sipariş Yönetimi) tutar dolu gelir ve tahsilat o siparişi kapatır
type Kapat = { id: number; fis_no: number; kalan: number }
export function TahsilatEkle(p: { musteri: { id: number; ad: string }; siparis?: Kapat; kapat: () => void; bitti: (m: string) => void }) {
  const l = useListeler()
  return <TahsilatFormu t={null} ilk={p.musteri} siparis={p.siparis} {...l} kapat={p.kapat} bitti={p.bitti} />
}

export default function TahsilatYonetimi() {
  const [bas, setBas] = useState(bugun())
  const [bit, setBit] = useState(bugun())
  const [durum, setDurum] = useState('')
  const [q, setQ] = useState('')
  const [suz, setSuz] = useState<Record<string, string>>({})
  const [sirala, setSirala] = useState({ k: 'tarih', ters: true })
  const [liste, setListe] = useState<T[] | null>(null)
  const [secili, setSecili] = useState<Set<number>>(new Set())
  const [pencere, setPencere] = useState<'ekle' | T | null>(null)
  const { plasiyerler, poslar } = useListeler()
  const [hata, setHata] = useState('')
  const [mesaj, setMesaj] = useState('')
  const [bekle, setBekle] = useState(false)
  const [surum, setSurum] = useState(0)
  const yenile = () => setSurum((x) => x + 1)

  const getir = useCallback(async () => {
    const hepsi: T[] = []
    for (let i = 0; ; i += SAYFA) {
      let s = sb.from('tahsilat').select(SECIM).gte('zaman', `${bas}T00:00:00+03:00`).lte('zaman', `${bit}T23:59:59.999+03:00`)
      s = durum ? s.eq('durum', durum) : s.neq('durum', 'silindi')
      const { data, error } = await s.order('id', { ascending: false }).range(i, i + SAYFA - 1)
      if (error) throw error
      hepsi.push(...((data ?? []) as unknown as (T & { avans: boolean })[]).map((x) => ({ ...x, yontem: x.avans ? 'avans' : x.yontem })))
      if ((data?.length ?? 0) < SAYFA) return hepsi
    }
  }, [bas, bit, durum])
  useEffect(() => {
    let iptal = false
    getir().then((l) => { if (!iptal) { setListe(l); setHata('') } }, (e) => { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)) } })
    return () => { iptal = true }
  }, [getir, surum])
  useEffect(() => { setSecili(new Set()); setListe(null) }, [bas, bit, durum])
  useEffect(() => {
    // Peş peşe gelen tahsilatlarda liste en çok 10 saniyede bir yenilenir
    let t: ReturnType<typeof setTimeout> | undefined, son = 0
    const k = sb.channel('tahsilat-yonetimi').on('postgres_changes', { event: '*', schema: 'public', table: 'tahsilat' }, () => { t ??= setTimeout(() => { t = undefined; son = Date.now(); yenile() }, Math.max(400, 10_000 - (Date.now() - son))) }).subscribe()
    return () => { clearTimeout(t); sb.removeChannel(k) }
  }, [])

  // Verilen sütunların süzgeci atlanabilir: özet penceresi ödeme şekli ve plasiyer toplamlarını öyle bulur
  const suzulen = useCallback((atla: string[] = []) => {
    const ara = kucuk(q.trim())
    return (liste ?? []).filter((x) => KOLONLAR.every((c) => atla.includes(c.k) || !suz[c.k]?.trim() || (LISTEDEN.includes(c.k) ? c.deger(x) === suz[c.k] || (c.k === 'tip' && x.yontem === 'avans' && suz.tip === YONTEM.kart) : kucuk(c.deger(x)).includes(kucuk(suz[c.k].trim())))) && (!ara || KOLONLAR.some((c) => kucuk(c.deger(x)).includes(ara)) || [x.siparis?.fis_no, x.musteri?.mava_kodu].some((n) => kucuk(String(n ?? '')).includes(ara))) // fiş ve müşteri no listede yok ama aranınca bulunur
   )
  }, [liste, q, suz])
  const gorunen = useMemo(() => {
    const l = suzulen()
    const c = KOLONLAR.find((z) => z.k === sirala.k)!
    return l.sort((a, b) => (c.sira ? c.sira(a) - c.sira(b) : c.deger(a).localeCompare(c.deger(b), 'tr')) * (sirala.ters ? -1 : 1))
  }, [suzulen, sirala])
  const suzYaz = (k: string, v: string) => setSuz((x) => ({ ...x, [k]: v }))
  const secenek = (k: string) => {
    const var_ = (liste ?? []).map((x) => KOLONLAR.find((c) => c.k === k)!.deger(x)).filter(Boolean)
    return [...new Set([...(k === 'yapan' ? [buyuk(MERKEZ), ...plasiyerler.map((p) => p.ad)] : k === 'tip' ? Object.values(YONTEM) : poslar.map((p) => p.ad)), ...var_, ...(suz[k] ? [suz[k]] : [])])]
  }
  const suzuluMu = !!q.trim() || Object.values(suz).some((v) => v.trim())
  const ozet = [suz.yapan, suz.tip, suz.banka].filter(Boolean).join(' · ')
  const secilenler = gorunen.filter((x) => secili.has(x.id))
  const toplam = (y?: string) => gorunen.filter((x) => x.durum !== 'silindi' && (y ? x.yontem === y || (y === 'kart' && x.yontem === 'avans') : x.yontem !== 'indirim')).reduce((t, x) => t + Number(x.tutar), 0)
  const sec = (id: number) => setSecili((s) => { const y = new Set(s); if (!y.delete(id)) y.add(id); return y })

  const durumYap = async (d: string, l: T[]) => {
    if (!l.length) return
    const tek = l.length === 1 ? `${adSoyad(l[0].musteri ?? {})} · ${tl(l[0].tutar)} tahsilatı` : `Seçili ${l.length} tahsilat`
    const gecmis = l.some((x) => gunu(x.zaman) < bugun())
    // Teslimde alınan ödeme tek başına silinmez: sipariş de bekleyenlere döner, yoksa mal teslim görünüp parası eksik kalır
    const teslimli = d === 'silindi' ? l.filter((x) => x.siparis?.durum === 'teslim') : [], oteki = l.filter((x) => !teslimli.includes(x))
    const fisler = new Map(teslimli.map((x) => [x.siparis_id!, x.siparis!.fis_no]))
    const son = gecmis ? ' Geçmiş günün kasası da değişir.' : ''
    const soru = fisler.size
      ? `${tek} silinsin mi?\n\nBu ödeme teslimde alınmış (fiş ${[...fisler.values()].join(', ')}). Silinirse siparişin teslimi de geri alınır: sipariş yeniden bekleyenlere döner, ürünler depoya geri yazılır.${son}`
      : l.every((x) => x.siparis_id) ? `${tek} silinsin mi?\n\nSiparişi teslim edilmiş değil, bu para kasadan düşer.${son}` : `${tek} silinsin mi?\n\nMüşterinin borcu bu tutar kadar artar.${son}`
    if (d === 'silindi' && !confirm(soru)) return
    setBekle(true); setMesaj('')
    let adet = 0, error = null
    for (const id of fisler.keys()) {
      if (error) break
      error = (await sb.rpc('siparis_teslim_geri_al', { p_siparis: id })).error
      if (!error) adet += teslimli.filter((x) => x.siparis_id === id).length
    }
    if (!error && oteki.length) { const s = await sb.rpc('tahsilat_durum', { p_idler: oteki.map((x) => x.id), p_durum: d }); error = s.error; adet += Number(s.data ?? 0) }
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); yenile(); return }
    setHata(''); setMesaj(`${adet} tahsilat ${d === 'silindi' ? 'silindi' : 'geri getirildi'}${fisler.size ? ` · fiş ${[...fisler.values()].join(', ')} yeniden bekleyenlerde` : ''}`); setSecili(new Set()); yenile()
  }
  const excel = () => {
    const l = secilenler.length ? secilenler : gorunen
    tabloExcel(`tahsilatlar-${bas}-${bit}`, `Tahsilatlar ${tarih(bas)} – ${tarih(bit)}${ozet ? ` · ${ozet}` : ''}`, KOLONLAR.map((c) => c.ad), l.map((x) => KOLONLAR.map((c) => (c.k === 'tutar' ? Number(x.tutar) : c.deger(x)))))
      .catch((e) => { hataKaydet(e); setHata(hataMetni(e)) })
  }
  const bitti = (m: string) => { setPencere(null); setHata(''); setMesaj(m); yenile() }

  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Tahsilat Yönetimi</div>
      <div className="k-arac">
        <button className="k-btn yesil" onClick={() => setPencere('ekle')}>+ Ekle</button>
        <button className="k-btn mavi" disabled={secilenler.length !== 1} onClick={() => setPencere(secilenler[0])}>Düzenle</button>
        <button className="k-btn kirmizi" disabled={bekle || !secilenler.some((x) => x.durum !== 'silindi')} onClick={() => durumYap('silindi', secilenler.filter((x) => x.durum !== 'silindi'))}>Sil</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={excel}>Excel</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => print()}>Yazdır</button>
        <button className="k-btn beyaz" disabled={bekle || !secilenler.some((x) => x.durum !== 'islemde')} onClick={() => durumYap('islemde', secilenler.filter((x) => x.durum !== 'islemde'))} title="Silinen tahsilatı geri getirir">Geri getir</button>
        {secilenler.length > 0 && <b>{secilenler.length} seçili · {tl(secilenler.reduce((t, x) => t + Number(x.tutar), 0))}</b>}
      </div>
      <div className="k-arac">
        <input type="date" className="k-kutu" value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç tarihi" />
        <input type="date" className="k-kutu" value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş tarihi" />
        <select className="k-kutu" value={durum} onChange={(e) => setDurum(e.target.value)} aria-label="Durum"><option value="">Silinmeyenler</option>{Object.entries(DURUM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className={`k-kutu ${suz.yapan ? 'k-suzulu' : ''}`} value={suz.yapan ?? ''} onChange={(e) => suzYaz('yapan', e.target.value)} aria-label="Tahsilat yapan"><option value="">Tahsilat yapan: herkes</option>{secenek('yapan').map((v) => <option key={v}>{v}</option>)}</select>
        <div className="k-sekil" role="group" aria-label="Ödeme şekli">
          {['', ...Object.values(YONTEM)].map((v) => <button key={v} className={(suz.tip ?? '') === v ? 'acik' : ''} aria-pressed={(suz.tip ?? '') === v} onClick={() => suzYaz('tip', v)}>{v || 'Hepsi'}</button>)}
        </div>
        <button className="k-btn mavi" onClick={yenile}>Yenile</button>
        {suzuluMu && <button className="k-btn turuncu" onClick={() => { setSuz({}); setQ('') }}>✕ Süzgeci temizle</button>}
        <label className="k-ara">Ara: <input className="k-kutu" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      {mesaj && !hata && <div className="k-mesaj tamam" onClick={() => setMesaj('')}>{mesaj}</div>}
      <div className="k-liste">
        <table className="k-tablo">
          <thead>
            <tr>
              <th className="k-isaret"><input type="checkbox" aria-label="Hepsini seç" checked={gorunen.length > 0 && secilenler.length === gorunen.length} onChange={(e) => setSecili(new Set(e.target.checked ? gorunen.map((x) => x.id) : []))} /></th>
              {KOLONLAR.map((c) => <th key={c.k} aria-sort={sirala.k === c.k ? (sirala.ters ? 'descending' : 'ascending') : undefined}>
                <button onClick={() => setSirala((s) => ({ k: c.k, ters: s.k === c.k ? !s.ters : false }))}>{c.ad}{sirala.k === c.k ? (sirala.ters ? ' ▼' : ' ▲') : ''}</button></th>)}
            </tr>
            <tr className="k-suz"><th />{KOLONLAR.map((c) => <th key={c.k}>{LISTEDEN.includes(c.k)
              ? <select className={`k-kutu ${suz[c.k] ? 'k-suzulu' : ''}`} aria-label={`${c.ad} seç`} value={suz[c.k] ?? ''} onChange={(e) => suzYaz(c.k, e.target.value)}><option value="">Hepsi</option>{secenek(c.k).map((v) => <option key={v}>{v}</option>)}</select>
              : <input className="k-kutu" placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => suzYaz(c.k, e.target.value)} />}</th>)}</tr>
          </thead>
          <tbody>
            {gorunen.map((x) => (
              <tr key={x.id} className={`tikla d-${x.durum === 'silindi' ? 'iptal' : x.durum === 'islemde' ? 'yeni' : 'teslim'} ${secili.has(x.id) ? 'secili' : ''}`} onClick={() => sec(x.id)} onDoubleClick={() => setPencere(x)}>
                <td className="k-isaret"><input type="checkbox" aria-label={`${adSoyad(x.musteri ?? {})} tahsilatını seç`} checked={secili.has(x.id)} onClick={(e) => e.stopPropagation()} onChange={() => sec(x.id)} /></td>
                {KOLONLAR.map((c) => <td key={c.k} style={c.sag ? { textAlign: 'right', fontWeight: 700 } : undefined}>{c.deger(x)}</td>)}
              </tr>
            ))}
            {!gorunen.length && <tr><td colSpan={KOLONLAR.length + 1} style={{ padding: 18 }}>{liste ? 'Bu süzgece uyan tahsilat yok.' : hata ? 'Liste alınamadı.' : 'Yükleniyor…'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="k-toplam k-tah-toplam">
        <span>{ozet && <b className="k-kategori-ad">{ozet}</b>} {gorunen.length} tahsilat</span>
        {Object.entries(YONTEM).filter(([k]) => k !== 'avans' && (k !== 'iade' || toplam(k))).map(([k, v]) => <span key={k}>{v}: {tl(toplam(k))}{k === 'kart' && toplam('avans') > 0 && <small> (avans {tl(toplam('avans'))})</small>}</span>)}
        <span>Toplam (indirim hariç): {tl(toplam())}</span>
      </div>
      <OzetPencere sekiller={suzulen(['tip'])} tip={suz.tip ?? ''} yapan={suz.yapan ?? ''} sec={suzYaz} />
      {pencere && <TahsilatFormu t={pencere === 'ekle' ? null : pencere} plasiyerler={plasiyerler} poslar={poslar} kapat={() => setPencere(null)} bitti={bitti} />}
    </main>
  )
}

// Sağ alttaki küçültülebilen özet: ödeme şekline basınca liste süzülür, tekrar basınca kalkar
function OzetPencere({ sekiller, tip, yapan, sec }: { sekiller: T[]; tip: string; yapan: string; sec: (k: string, v: string) => void }) {
  const [acik, setAcik] = useState(() => { try { const v = localStorage.getItem('tahsilat_ozet'); return v ? v === 'acik' : innerWidth >= 1500 } catch { return true } })
  const ac = (v: boolean) => { setAcik(v); try { localStorage.setItem('tahsilat_ozet', v ? 'acik' : 'kapali') } catch { /* */ } }
  const gecerli = (l: T[]) => l.filter((x) => x.durum !== 'silindi')
  const topla = (l: T[]) => l.reduce((t, x) => t + Number(x.tutar), 0)
  const sekil = (y: string) => gecerli(sekiller).filter((x) => x.yontem === y || (y === 'kart' && x.yontem === 'avans'))
  const para = gecerli(sekiller).filter((x) => x.yontem !== 'indirim')
  const satirlar = Object.entries(YONTEM).map(([k, ad]) => ({ ad, l: sekil(k), k })).filter((x) => ['nakit', 'kart', 'havale'].includes(x.k) || x.l.length || x.ad === tip)
  if (!acik) return <button className="k-ozet-kucuk" onClick={() => ac(true)} title="Özeti aç">▲ Özet · <b>{tl(topla(para))}</b>{(yapan || tip) && <i>{[yapan, tip].filter(Boolean).join(' · ')}</i>}</button>
  return (
    <aside className="k-ozet" aria-label="Tahsilat özeti">
      <header><b>{yapan || 'Bütün tahsilatlar'}</b><button onClick={() => ac(false)} aria-label="Özeti küçült" title="Küçült">—</button></header>
      <div className="k-ozet-sekil">
        {satirlar.map((x) => <button key={x.k} className={`y-${x.k} ${tip === x.ad ? 'acik' : ''}`} aria-pressed={tip === x.ad} onClick={() => sec('tip', tip === x.ad ? '' : x.ad)}><span>{x.k === 'avans' ? '· bunun avansı' : x.ad}</span><b>{tl(topla(x.l))}</b></button>)}
        <button className={`toplam ${tip ? '' : 'acik'}`} aria-pressed={!tip} onClick={() => sec('tip', '')}><span>Toplam</span><b>{tl(topla(para))}</b></button>
      </div>
    </aside>
  )
}

type Satir = { no: number; yontem: string; tutar: string; pos: string; vade: string; aciklama: string; siparis?: string }
type Acik = { id: number; kalan: number; teslim_zamani: string; fis_no?: number }
let satirNo = 0
const bosSatir = (): Satir => ({ no: ++satirNo, yontem: 'nakit', tutar: '', pos: '', vade: '', aciklama: '' })
type Bulunan = { id: number; mava_kodu: string | null; ad: string | null; soyad: string | null; telefon: string | null; semt: string | null }

// MAVA'daki Tahsilat penceresi: bir makbuzda birden çok ödeme (nakit + kart gibi) girilebilir
function TahsilatFormu({ t, ilk, siparis, plasiyerler, poslar, kapat, bitti }: { t: T | null; ilk?: { id: number; ad: string }; siparis?: Kapat; plasiyerler: Ad[]; poslar: Ad[]; kapat: () => void; bitti: (m: string) => void }) {
  const [q, setQ] = useState('')
  const [sonuc, setSonuc] = useState<Bulunan[] | null>(null)
  const [musteri, setMusteri] = useState<{ id: number; ad: string } | null>(t?.musteri_id ? { id: t.musteri_id, ad: adSoyad(t.musteri ?? {}) } : ilk ?? null)
  const [bakiye, setBakiye] = useState<number | null>(null)
  const [acikSiparis, setAcikSiparis] = useState<Acik[]>([]) // indirim yapılabilecek, parası tam alınmamış son siparişler
  const [gun, setGun] = useState(t ? gunu(t.zaman) : bugun())
  const [yapan, setYapan] = useState(String(t?.plasiyer_id ?? ''))
  const [satirlar, setSatirlar] = useState<Satir[]>(() => [t ? { no: ++satirNo, yontem: t.yontem, tutar: String(Number(t.tutar)).replace('.', ','), pos: String(t.pos_id ?? ''), vade: t.vade ?? '', aciklama: t.aciklama ?? '' } : { ...bosSatir(), ...(siparis ? { tutar: String(siparis.kalan).replace('.', ',') } : {}) }])
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const kilitli = !!t && t.durum !== 'islemde'

  useEffect(() => {
    if (musteri || q.trim().length < 2) { setSonuc(null); return }
    let iptal = false
    const z = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data, error }) => {
      if (iptal) return
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else setSonuc((data ?? []) as Bulunan[])
    }), 300)
    return () => { iptal = true; clearTimeout(z) }
  }, [q, musteri])
  const musteriId = musteri?.id
  useEffect(() => {
    setBakiye(null); setAcikSiparis([])
    if (!musteriId) return
    let iptal = false
    sb.from('siparis_veresiye').select('id, kalan, teslim_zamani').eq('musteri_id', musteriId).order('teslim_zamani', { ascending: false }).limit(8).then(async ({ data }) => {
      if (!data?.length) return
      const { data: f } = await sb.from('siparis').select('id, fis_no').in('id', data.map((x) => x.id))
      if (!iptal) setAcikSiparis((data as Acik[]).map((x) => ({ ...x, fis_no: f?.find((y) => y.id === x.id)?.fis_no })))
    })
    sb.rpc('musteri_bakiye', { p_musteri: musteriId }).then(({ data, error }) => { if (!iptal && !error) setBakiye(Number(data)) })
    return () => { iptal = true }
  }, [musteriId])
  // İndirim, bugün teslim edilmiş siparişe yazılırsa Günlük Kasa'da veresiye görünmez
  const indirimYeri = (s: Satir) => s.siparis ?? acikSiparis.find((x) => x.id === siparis?.id)?.id.toString() ?? String(acikSiparis.find((x) => gunu(x.teslim_zamani) === gun)?.id ?? '')
  const yaz = (no: number, a: Partial<Satir>) => setSatirlar((l) => l.map((x) => (x.no === no ? { ...x, ...a } : x)))
  const toplam = satirlar.reduce((x, s) => x + (sayiOku(s.tutar) ?? 0), 0)
  // Düzenlemede bakiye eski tutarı zaten düşmüş durumda
  const kalan = bakiye == null ? null : bakiye + (t && t.durum !== 'silindi' ? Number(t.tutar) : 0) - toplam

  const kaydet = async () => {
    if (bekle || kilitli) return
    if (!musteri) return setHata('Müşteri seçin.')
    for (const s of satirlar) {
      if (!((sayiOku(s.tutar) ?? 0) > 0)) return setHata('Her satıra sıfırdan büyük bir tutar yazın.')
      const yer = !t && s.yontem === 'indirim' ? acikSiparis.find((x) => String(x.id) === indirimYeri(s)) : undefined
      if (yer && (sayiOku(s.tutar) ?? 0) > Number(yer.kalan) + 0.009) return setHata(`Fiş ${yer.fis_no} için en çok ${tl(yer.kalan)} indirim yapılabilir.`)
      if (bankali(s.yontem) && !s.pos) return bankaUyar(() => setHata('Kredi kartı ve banka satırında hangi banka olduğunu seçin.'))
    }
    const ilkGun = t ? gunu(t.zaman) : bugun()
    if ((gun < bugun() || ilkGun < bugun()) && !confirm(`Bu kayıt ${tarih(gun)} gününün kasasını değiştirir. Devam edilsin mi?`)) return
    setBekle(true); setHata('')
    const no = istekNo('tahsilat', [siparis?.id ?? 0, musteri.id, gun, yapan, satirlar.map((s) => ({ ...s, no: 0 }))])
    if (!t && !(await benzerSor(musteri.id, gun, satirlar.map((s) => ({ tutar: sayiOku(s.tutar)!, yontem: yontemCoz(s.yontem).yontem })), no))) { setBekle(false); return }
    let error
    if (t) {
      const s = satirlar[0]
      ;({ error } = await sb.rpc('tahsilat_duzenle', { p_id: t.id, p: { tutar: sayiOku(s.tutar), ...yontemCoz(s.yontem), pos_id: s.pos, plasiyer_id: yapan, aciklama: s.aciklama.trim(), makbuz_no: t.makbuz_no ?? '', vade: s.vade, gun } }))
    } else {
      ;({ error } = await sb.from('tahsilat').upsert(satirlar.map((s, i) => ({
        istek: `${no}:${i}`,
        musteri_id: musteri.id, tutar: sayiOku(s.tutar)!, ...yontemCoz(s.yontem), pos_id: bankali(s.yontem) ? Number(s.pos) : null, plasiyer_id: Number(yapan) || null, siparis_id: s.yontem === 'indirim' ? Number(indirimYeri(s)) || null : null, ...(siparis && s.yontem !== 'indirim' ? { kapatilan_siparis_id: siparis.id } : {}),
        aciklama: s.aciklama.trim() || (s.yontem === 'avans' ? 'Avans' : s.yontem === 'indirim' ? 'İndirim' : siparis ? `Cariden tahsilat · fiş ${siparis.fis_no}` : 'Cariden tahsilat'), vade: s.yontem === 'cek' && s.vade ? s.vade : null,
        zaman: gun === bugun() ? new Date().toISOString() : `${gun}T12:00:00+03:00`,
      })), { onConflict: 'istek', ignoreDuplicates: true }))
      if (!error) istekBitti('tahsilat')
    }
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    bitti(`${musteri.ad} · ${tl(toplam)} ${t ? 'düzeltildi' : 'tahsilat kaydedildi'}.`)
  }

  return (
    <div className="pencere-arka">
      <div className="pencere tah-pencere" role="dialog" aria-label="Tahsilat" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); kapat() } if (e.key === 'F9') { e.preventDefault(); if (!e.repeat) void kaydet() } }}>
        <h2 style={{ fontSize: 18 }}>{t ? 'Tahsilat Düzenle' : 'Tahsilat'}</h2>
        {kilitli && <div className="uyari turuncu">Bu tahsilat "{DURUM[t.durum]}". Değiştirmek için listede seçip önce <b>Geri getir</b> deyin.</div>}
        {siparis && <div className="uyari">Bu tahsilat fiş {siparis.fis_no} için yazılacak. Siparişin kalanı {tl(siparis.kalan)}.</div>}
        {t?.siparis_id && t.yontem === 'indirim' && <div className="uyari">Bu indirim fiş {t.siparis?.fis_no} için yapılmış.</div>}
        {t?.siparis_id && t.yontem !== 'indirim' && <div className="uyari">Bu ödeme fiş {t.siparis?.fis_no} teslim edilirken alınmış. Ödeme tipini değiştirirseniz siparişte de değişir.</div>}
        {!musteri ? (
          <div>
            <input className="giris-kutu" autoFocus placeholder="Müşteri ara: telefon, isim ya da müşteri no" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Müşteri ara" />
            {sonuc && <div className="sonuclar" style={{ maxHeight: 240 }}>
              {sonuc.map((m) => <button key={m.id} className="sonuc" onClick={() => setMusteri({ id: m.id, ad: adSoyad(m) })}><span><b>{adSoyad(m)}</b> <span className="soluk kucuk">{m.mava_kodu} · {telefonGoster(m.telefon)} · {m.semt}</span></span></button>)}
              {!sonuc.length && <span className="soluk" style={{ padding: 8 }}>Müşteri bulunamadı.</span>}
            </div>}
          </div>
        ) : (
          <div className="tah-musteri">
            <b>{musteri.ad}</b>
            <span>Bakiye: <b>{bakiye != null ? tl(bakiye) : '…'}</b></span>
            <span>Kayıttan sonra: <b>{kalan != null ? tl(kalan) : '…'}</b></span>
            {!t && !ilk && <button className="dugme" onClick={() => { setMusteri(null); setQ('') }}>Değiştir</button>}
          </div>
        )}
        <div className="tah-alanlar">
          <label className="alan">Tarih<input type="date" className="giris-kutu" disabled={kilitli} max={bugun()} value={gun} onChange={(e) => e.target.value && setGun(e.target.value)} /></label>
          <label className="alan">Tahsilat yapan<select className="giris-kutu" disabled={kilitli} value={yapan} onChange={(e) => setYapan(e.target.value)}><option value="">{buyuk(MERKEZ)}</option>{t?.plasiyer_id && !plasiyerler.some((p) => p.id === t.plasiyer_id) && <option value={t.plasiyer_id}>{buyuk(t.plasiyer?.ad ?? '')}</option>}{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>
        </div>
        <table className="k-tablo tah-satirlar">
          <thead><tr><th>ÖDEME ŞEKLİ</th><th>TUTAR</th><th>BANKA / VADE / FİŞ</th><th>AÇIKLAMA</th>{!t && <th />}</tr></thead>
          <tbody>{satirlar.map((s) => (
            <tr key={s.no}>
              <td><select className="k-kutu" aria-label="Ödeme şekli seç" disabled={kilitli} value={s.yontem} onChange={(e) => yaz(s.no, { yontem: e.target.value })}>{Object.entries(YONTEM).filter(([k]) => (k !== 'iade' || t?.yontem === 'iade') && (!t?.siparis_id || (t.yontem === 'indirim' ? k === 'indirim' : ['nakit', 'kart', 'havale'].includes(k) || k === t.yontem))).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
              <td><input className="k-kutu" aria-label="Tutar" autoFocus={!!ilk} inputMode="decimal" disabled={kilitli} value={s.tutar} onChange={(e) => yaz(s.no, { tutar: e.target.value })} style={{ textAlign: 'right' }} /></td>
              <td>{bankali(s.yontem) ? <select className="k-kutu" aria-label="Banka" {...bankaBos(s.pos)} disabled={kilitli} value={s.pos} onChange={(e) => yaz(s.no, { pos: e.target.value })}><option value="">Banka seçin</option>{poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select>
                : s.yontem === 'cek' ? <input type="date" className="k-kutu" aria-label="Vade tarihi" disabled={kilitli} value={s.vade} onChange={(e) => yaz(s.no, { vade: e.target.value })} />
                : s.yontem === 'indirim' && !t && acikSiparis.length ? <select className="k-kutu" aria-label="İndirim yapılan sipariş" value={indirimYeri(s)} onChange={(e) => yaz(s.no, { siparis: e.target.value })}>{acikSiparis.map((x) => <option key={x.id} value={x.id}>Fiş {x.fis_no} · {tarih(x.teslim_zamani)} · kalan {tl(x.kalan)}</option>)}<option value="">Eski borçtan</option></select> : '—'}</td>
              <td><input className="k-kutu" aria-label="Açıklama" disabled={kilitli} value={s.aciklama} onChange={(e) => yaz(s.no, { aciklama: e.target.value })} /></td>
              {!t && <td><button className="dugme" aria-label="Satırı sil" disabled={satirlar.length === 1} onClick={() => setSatirlar((l) => l.filter((x) => x.no !== s.no))}>✕</button></td>}
            </tr>
          ))}</tbody>
        </table>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {!t ? <button className="dugme" onClick={() => setSatirlar((l) => [...l, bosSatir()])}>+ Ödeme satırı ekle</button> : <span />}
          <b style={{ fontSize: 18 }}>Toplam: {tl(toplam)}</b>
        </div>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Kapat</button>
          {!kilitli && <button className="dugme ana" disabled={bekle} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : <>Kaydet <kbd>F9</kbd></>}</button>}
        </div>
      </div>
    </div>
  )
}
