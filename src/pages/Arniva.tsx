import { Fragment, useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, saat, tarih, tl } from '../lib/format'
import { AKTARICI_AYAR, arnivaVeri } from '../lib/arniva'
import ArnivaPencere from '../components/ArnivaPencere'
import SagTik, { type SagTikYer } from '../components/SagTik'
import ArnivaTahsilatPencere from '../components/ArnivaTahsilatPencere'
import './klasik.css'
import '../components/arniva.css'

// Arniva'ya aktarım tek yerde: teslim edilen siparişler ve tahsilatlar ayrı sekmelerde seçilip gönderilir.
type Kisi = { ad: string | null; soyad: string | null; unvan: string | null }
type Gon = { firma: string; durum: string; fisno: string | null; mesaj: string | null }
type Sip = { id: number; fis_no: number; teslim_zamani: string; odeme_yontemi: string | null; notlar: string | null; musteri: Kisi | null; plasiyer: { ad: string } | null
  satirlar: { id: number; adet: number; birim_fiyat: number; urun: { ad: string } | null }[]; arniva: Gon[] }
type Kolon<T> = { k: string; ad: string; sag?: boolean; deger: (x: T) => string }
export type Tah = {
  id: number; zaman: string; tutar: number; yontem: string; avans: boolean; durum: string; aciklama: string | null; makbuz_no: string | null; vade: string | null; musteri_id: number | null; pos_id: number | null
  musteri: (Kisi & { mava_kodu: string | null; vergi_no: string | null; vergi_dairesi: string | null }) | null; plasiyer: { ad: string } | null; pos: { ad: string } | null; arniva: Gon[]
}

const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const gunOnce = (n: number) => new Date(Date.now() + 3 * 3600e3 - n * 864e5).toISOString().slice(0, 10)
const kucuk = (s: string) => s.toLocaleLowerCase('tr-TR')
const SAYFA = 1000
export const TAH_YONTEM: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', havale: 'Banka', cek: 'Çek / Senet', iade: 'Nakit İade' }
export const tahYontem = (x: Tah) => (x.avans ? 'Kredi Kartı (avans)' : TAH_YONTEM[x.yontem] ?? x.yontem)
const SEKIL: [string, string, (x: Tah) => boolean][] = [
  ['', 'Hepsi', () => true],
  ['nakit', 'Nakit', (x) => x.yontem === 'nakit' && !x.avans],
  ['kart', 'Kredi Kartı', (x) => x.yontem === 'kart' || x.avans],
  ['havale', 'Banka', (x) => x.yontem === 'havale' && !x.avans],
  ['diger', 'Diğer', (x) => !['nakit', 'kart', 'havale'].includes(x.yontem) && !x.avans],
]
const ODEME: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', havale: 'Banka', cek: 'Çek / Senet' }
const firmaOku = () => { try { return localStorage.getItem('arniva_firma') ?? '' } catch { return '' } }

async function sayfali<T>(sorgu: (i: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const hepsi: T[] = []
  for (let i = 0; ; i += SAYFA) {
    const { data, error } = await sorgu(i)
    if (error) throw error
    hepsi.push(...((data ?? []) as T[]))
    if (((data as T[] | null)?.length ?? 0) < SAYFA) return hepsi
  }
}

export default function Arniva({ alt, setAlt }: { alt: string; setAlt: (a: string) => void }) {
  const sekme = alt === 'tahsilat' ? 'tahsilat' : 'siparis'
  const [firma, setFirma] = useState(firmaOku)
  const [baglanti, setBaglanti] = useState<'bekle' | 'var' | 'yok'>('bekle')
  const [bas, setBas] = useState(gunOnce(7)), [bit, setBit] = useState(bugun())
  const [goster, setGoster] = useState<'gitmedi' | 'gitti' | ''>('gitmedi')
  const [q, setQ] = useState('')
  const [hata, setHata] = useState(''), [mesaj, setMesaj] = useState('')

  useEffect(() => {
    // Firma aktarıcıdan öğrenilir ve hatırlanır; aktarıcı kapalıysa son bilinen firma gösterilir
    arnivaVeri().then((v) => { setFirma(v.firma); setBaglanti('var'); try { localStorage.setItem('arniva_firma', v.firma) } catch { /* hatırlanmasa da olur */ } }, () => setBaglanti('yok'))
  }, [])

  const ortak = { firma, bas, bit, goster, q, setHata, setMesaj }
  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Arniva Aktarımı {firma && <span className="k-arniva-firma">Firma {firma.replace('/', ' · Dönem ')}</span>}
        {baglanti === 'yok' && <small className="k-arniva-uyari">Bu bilgisayarda aktarıcı çalışmıyor. Göndermek için aktarıcının kurulu olduğu bilgisayarı kullanın (<a href={AKTARICI_AYAR} target="_blank" rel="noreferrer">ayar sayfası</a>).</small>}</div>
      <div className="k-sekmeler k-arniva-sekme">
        <button className={sekme === 'siparis' ? 'acik' : ''} onClick={() => { setAlt('siparis'); setMesaj(''); setHata('') }}>Siparişler</button>
        <button className={sekme === 'tahsilat' ? 'acik' : ''} onClick={() => { setAlt('tahsilat'); setMesaj(''); setHata('') }}>Tahsilatlar</button>
      </div>
      <div className="k-arac">
        <input type="date" className="k-kutu" value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç tarihi" />
        <input type="date" className="k-kutu" value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş tarihi" />
        <select className="k-kutu" value={goster} onChange={(e) => setGoster(e.target.value as typeof goster)} aria-label="Gösterilecekler">
          <option value="gitmedi">Arniva'ya İşlenmeyenler</option><option value="gitti">İşlenenler</option><option value="">Hepsi</option>
        </select>
        <label className="k-ara">ARA: <input className="k-kutu" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      {mesaj && !hata && <div className="k-mesaj tamam" onClick={() => setMesaj('')}>{mesaj}</div>}
      {sekme === 'siparis' ? <Siparisler key="s" {...ortak} /> : <Tahsilatlar key="t" {...ortak} />}
    </main>
  )
}

type Ortak = { firma: string; bas: string; bit: string; goster: string; q: string; setHata: (s: string) => void; setMesaj: (s: string) => void }

const buyuk = (a: string) => a.toLocaleUpperCase('tr-TR')

// Sütun süzgeçleri: her sütunun altına yazılan metin o sütunda aranır (Teslim eden ve ödeme listeden seçilir)
function useSuzgec<T>(kolonlar: Kolon<T>[], listeden: string[]) {
  const [suz, setSuz] = useState<Record<string, string>>({})
  const uyar = (x: T) => kolonlar.every((c) => !suz[c.k]?.trim() || (listeden.includes(c.k) ? c.deger(x) === suz[c.k] : kucuk(c.deger(x)).includes(kucuk(suz[c.k].trim()))))
  const satir = (liste: T[]) => <tr className="k-suz"><th />{kolonlar.map((c) => <th key={c.k}>{listeden.includes(c.k)
    ? <select className={`k-kutu ${suz[c.k] ? 'k-suzulu' : ''}`} aria-label={`${c.ad} seç`} value={suz[c.k] ?? ''} onChange={(e) => setSuz((z) => ({ ...z, [c.k]: e.target.value }))}><option value="">Hepsi</option>{[...new Set(liste.map(c.deger).filter(Boolean))].sort((p, q) => p.localeCompare(q, 'tr')).map((v) => <option key={v}>{v}</option>)}</select>
    : <input className={`k-kutu ${suz[c.k] ? 'k-suzulu' : ''}`} placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => setSuz((z) => ({ ...z, [c.k]: e.target.value }))} />}</th>)}</tr>
  const dolu = Object.values(suz).some((v) => v.trim())
  return { uyar, satir, dolu, temizle: () => setSuz({}) }
}

function Siparisler({ firma, bas, bit, goster, q, setHata }: Ortak) {
  const [liste, setListe] = useState<Sip[] | null>(null)
  const [secili, setSecili] = useState<Set<number>>(new Set())
  const [acik, setAcik] = useState<Set<number>>(new Set())
  const [pencere, setPencere] = useState<number[] | null>(null)
  const [menu, setMenu] = useState<{ yer: SagTikYer; x: Sip } | null>(null)
  const [surum, setSurum] = useState(0)
  useEffect(() => {
    let iptal = false
    setListe(null); setSecili(new Set())
    sayfali<Sip>((i) => sb.from('siparis').select('id, fis_no, teslim_zamani, odeme_yontemi, notlar, musteri:musteri_id(ad, soyad, unvan), plasiyer:plasiyer_id(ad), satirlar:siparis_satir(id, adet, birim_fiyat, urun:urun_id(ad)), arniva:arniva_gonderim(firma, durum, fisno, mesaj)')
      .eq('durum', 'teslim').or('tip.is.null,tip.neq.ariza').gte('teslim_zamani', `${bas}T00:00:00+03:00`).lte('teslim_zamani', `${bit}T23:59:59.999+03:00`).order('teslim_zamani', { ascending: false }).range(i, i + SAYFA - 1))
      .then((l) => { if (!iptal) { setListe(l); setHata('') } }, (e) => { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)) } })
    return () => { iptal = true }
  }, [bas, bit, surum, setHata])
  const gon = (x: Sip) => x.arniva.find((a) => a.firma === firma)
  const tutar = (x: Sip) => x.satirlar.reduce((t, s) => t + Number(s.adet) * Number(s.birim_fiyat), 0)
  const kolonlar: Kolon<Sip>[] = [
    { k: 'fis', ad: 'FİŞ NO', deger: (x) => String(x.fis_no) },
    { k: 'teslim', ad: 'TESLİM', deger: (x) => `${tarih(x.teslim_zamani)} ${saat(x.teslim_zamani)}` },
    { k: 'musteri', ad: 'MÜŞTERİ', deger: (x) => adSoyad(x.musteri ?? {}) },
    { k: 'eden', ad: 'TESLİM EDEN', deger: (x) => buyuk(x.plasiyer?.ad ?? 'Merkez') },
    { k: 'odeme', ad: 'ÖDEME', deger: (x) => ODEME[x.odeme_yontemi ?? ''] ?? 'Cari' },
    { k: 'tutar', ad: 'TUTAR', sag: true, deger: (x) => tl(tutar(x)) },
    { k: 'arniva', ad: 'ARNİVA', deger: (x) => { const g = gon(x); return g?.durum === 'gitti' ? `✓ Sipariş ${g.fisno ?? ''}` : g?.durum === 'hata' ? `Hata: ${g.mesaj ?? ''}` : 'Gitmedi' } },
  ]
  const z = useSuzgec(kolonlar, ['eden', 'odeme'])
  const gorunen = useMemo(() => (liste ?? []).filter((x) => {
    const g = gon(x)?.durum === 'gitti'
    if (goster === 'gitmedi' ? g : goster === 'gitti' ? !g : false) return false
    const a = kucuk(q.trim())
    return z.uyar(x) && (!a || kolonlar.some((c) => kucuk(c.deger(x)).includes(a)))
  }), [liste, goster, q, firma, z.uyar]) // eslint-disable-line react-hooks/exhaustive-deps
  const secilenler = gorunen.filter((x) => secili.has(x.id))
  const sec = (id: number) => setSecili((s) => { const y = new Set(s); if (!y.delete(id)) y.add(id); return y })
  const ac = (id: number) => setAcik((s) => { const y = new Set(s); if (!y.delete(id)) y.add(id); return y })
  // Sağ tıklanan satır seçililerden biriyse seçililerin hepsi, değilse yalnız o sipariş gider; gönderme penceresi yine onay ister
  const sagTik = (x: Sip, e: MouseEvent) => { e.preventDefault(); setMenu({ yer: { x: e.clientX, y: e.clientY }, x }) }
  const menulu = menu ? (secili.has(menu.x.id) ? secilenler : [menu.x]) : [], gidecek = menulu.filter((x) => gon(x)?.durum !== 'gitti')
  const tikla = (x: Sip, e: MouseEvent) => (e.ctrlKey || e.metaKey ? sec(x.id) : ac(x.id))
  return <>
    <div className="k-arac">
      <button className="k-btn turuncu" disabled={!secilenler.length} onClick={() => setPencere(secilenler.map((x) => x.id))}>Arniva'ya Gönder</button>
      {secilenler.length > 0 && <b>{secilenler.length} seçili · {tl(secilenler.reduce((t, x) => t + tutar(x), 0))}</b>}
      {z.dolu && <button className="k-btn turuncu" onClick={z.temizle}>✕ Süzgeci Temizle</button>}
      <small className="k-ipucu">Teslim edilen siparişler Arniva'da Teklif &amp; Siparişler → Alınan Siparişler'e yazılır.</small>
    </div>
    <div className="k-liste">
      <table className="k-tablo">
        <thead><tr>
          <th className="k-isaret"><input type="checkbox" aria-label="Hepsini seç" checked={gorunen.length > 0 && secilenler.length === gorunen.length} onChange={(e) => setSecili(new Set(e.target.checked ? gorunen.map((x) => x.id) : []))} /></th>
          {kolonlar.map((c) => <th key={c.k}>{c.ad}</th>)}
        </tr>{z.satir(liste ?? [])}</thead>
        <tbody>
          {gorunen.map((x) => {
            const g = gon(x)
            return <Fragment key={x.id}>
              <tr className={`tikla ${g?.durum === 'gitti' ? 'd-teslim' : ''} ${secili.has(x.id) ? 'secili' : ''}`} onClick={(e) => tikla(x, e)} onContextMenu={(e) => sagTik(x, e)}>
                <td className="k-isaret" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Fiş ${x.fis_no} seç`} checked={secili.has(x.id)} onChange={() => sec(x.id)} /><button type="button" className="k-ac" aria-label={`Fiş ${x.fis_no} içeriği`} aria-expanded={acik.has(x.id)} onClick={() => ac(x.id)}>{acik.has(x.id) ? '▾' : '▸'}</button></td>
                {kolonlar.map((c) => <td key={c.k} className={c.k === 'arniva' ? (g?.durum === 'gitti' ? 'k-yesil-yazi' : g?.durum === 'hata' ? 'k-kirmizi-yazi' : '') : ''} style={c.sag ? { textAlign: 'right', fontWeight: 700 } : undefined}>{c.deger(x)}</td>)}
              </tr>
              {acik.has(x.id) && <tr className="k-detay"><td className="k-isaret" /><td colSpan={kolonlar.length}><div className="k-icerik k-arniva-icerik"><table><tbody>
                {x.satirlar.map((s) => <tr key={s.id}><td className="ki-adet">{Number(s.adet)}</td><td className="ki-urun">{s.urun?.ad}</td><td className="ki-birim">× {tl(s.birim_fiyat)}</td><td className="ki-tutar">{tl(Number(s.adet) * Number(s.birim_fiyat))}</td></tr>)}
                <tr className="ki-toplam"><td /><td className="ki-urun">Toplam</td><td /><td className="ki-tutar">{tl(tutar(x))}</td></tr>
              </tbody></table>{x.notlar && <p className="ki-notu">Not: {x.notlar}</p>}</div></td></tr>}
            </Fragment>
          })}
          {!gorunen.length && <tr><td colSpan={kolonlar.length + 1} style={{ padding: 18 }}>{liste ? 'Bu süzgece uyan sipariş yok.' : 'Yükleniyor…'}</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="k-toplam"><span>{gorunen.length} sipariş{secilenler.length > 0 && ` · ${secilenler.length} seçili`}</span><small className="k-ipucu">Satıra tıkla: içeriğini aç · Kutucuk ya da Ctrl ile tıkla: seç · Sağ tıkla: gönder</small><span>Toplam: {tl(gorunen.reduce((t, x) => t + tutar(x), 0))}</span></div>
    {menu && <SagTik key={`${menu.x.id}-${menu.yer.x}-${menu.yer.y}`} yer={menu.yer} kapat={() => setMenu(null)} baslik={menulu.length > 1 ? `Seçili ${menulu.length} sipariş` : `Fiş ${menu.x.fis_no} · ${adSoyad(menu.x.musteri ?? {})}`}
      secenekler={[{ ad: !gidecek.length ? "✓ Arniva'ya gönderilmiş" : gidecek.length > 1 ? `Arniva'ya Gönder (${gidecek.length} sipariş)` : "Arniva'ya Gönder", kapali: !gidecek.length, yap: () => setPencere(gidecek.map((x) => x.id)) }]} />}
    {pencere && <ArnivaPencere idler={pencere} kapat={(g) => { setPencere(null); if (g) setSurum((s) => s + 1) }} />}
  </>
}

function Tahsilatlar({ firma, bas, bit, goster, q, setHata, setMesaj }: Ortak) {
  const [liste, setListe] = useState<Tah[] | null>(null)
  const [cari, setCari] = useState<Record<number, { kodu: string | null; adi: string }>>({})
  const [secili, setSecili] = useState<Set<number>>(new Set())
  const [sekil, setSekil] = useState('')
  const [pencere, setPencere] = useState<Tah[] | null>(null)
  const [menu, setMenu] = useState<{ yer: SagTikYer; x: Tah } | null>(null)
  const [bekle, setBekle] = useState(false)
  const [surum, setSurum] = useState(0)
  const yenile = () => setSurum((s) => s + 1)
  const getir = useCallback(async () => {
    const l = await sayfali<Tah>((i) => sb.from('tahsilat').select('id, zaman, tutar, yontem, avans, durum, aciklama, makbuz_no, vade, musteri_id, pos_id, musteri:musteri_id(ad, soyad, unvan, mava_kodu, vergi_no, vergi_dairesi), plasiyer:plasiyer_id(ad), pos:pos_id(ad), arniva:arniva_tahsilat(firma, durum, fisno, mesaj)')
      .neq('durum', 'silindi').neq('yontem', 'indirim').gte('zaman', `${bas}T00:00:00+03:00`).lte('zaman', `${bit}T23:59:59.999+03:00`).order('zaman', { ascending: false }).range(i, i + SAYFA - 1))
    const m = [...new Set(l.map((x) => x.musteri_id).filter((x): x is number => x != null))], c: typeof cari = {}
    if (firma) for (let i = 0; i < m.length; i += 150) {
      const { data, error } = await sb.from('arniva_cari').select('musteri_id, kodu, adi').eq('firma', firma).in('musteri_id', m.slice(i, i + 150))
      if (error) throw error
      for (const x of data ?? []) c[x.musteri_id] = { kodu: x.kodu, adi: x.adi }
    }
    return { l, c }
  }, [bas, bit, firma])
  useEffect(() => {
    let iptal = false
    setListe(null); setSecili(new Set())
    getir().then(({ l, c }) => { if (!iptal) { setListe(l); setCari(c); setHata('') } }, (e) => { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)) } })
    return () => { iptal = true }
  }, [getir, surum, setHata])

  const gon = (x: Tah) => x.arniva.find((a) => a.firma === firma)
  const islendi = (x: Tah) => ['gitti', 'elle'].includes(gon(x)?.durum ?? '')
  const kolonlar: Kolon<Tah>[] = [
    { k: 'tarih', ad: 'TARİH', deger: (x) => `${tarih(x.zaman)} ${saat(x.zaman)}` },
    { k: 'musteri', ad: 'MÜŞTERİ', deger: (x) => adSoyad(x.musteri ?? {}) },
    { k: 'cari', ad: 'ARNİVA CARİSİ', deger: (x) => { const c = x.musteri_id != null ? cari[x.musteri_id] : undefined; return c ? `${c.kodu ?? ''} ${c.adi}` : 'Eşleşmedi' } },
    { k: 'yapan', ad: 'TAHSİLAT YAPAN', deger: (x) => buyuk(x.plasiyer?.ad ?? 'Merkez') },
    { k: 'sekil', ad: 'ÖDEME ŞEKLİ', deger: tahYontem },
    { k: 'banka', ad: 'BANKA / VADE', deger: (x) => x.pos?.ad ?? (x.vade ? tarih(x.vade) : '') },
    { k: 'tutar', ad: 'TUTAR', sag: true, deger: (x) => `${x.yontem === 'iade' ? '−' : ''}${tl(x.tutar)}` },
    { k: 'aciklama', ad: 'MAKBUZ / AÇIKLAMA', deger: (x) => [x.makbuz_no && `Makbuz ${x.makbuz_no}`, x.aciklama].filter(Boolean).join(' · ') },
    { k: 'arniva', ad: 'ARNİVA', deger: (x) => { const g = gon(x); return g?.durum === 'gitti' ? `✓ Arniva ${g.fisno ?? ''}` : g?.durum === 'elle' ? '✓ Elle işlendi' : g?.durum === 'hata' ? `Hata: ${g.mesaj ?? ''}` : 'İşlenmedi' } },
  ]
  const z = useSuzgec(kolonlar, ['yapan', 'banka'])
  const tarihli = useMemo(() => (liste ?? []).filter((x) => {
    if (goster === 'gitmedi' ? islendi(x) : goster === 'gitti' ? !islendi(x) : false) return false
    const a = kucuk(q.trim())
    return z.uyar(x) && (!a || kolonlar.some((c) => kucuk(c.deger(x)).includes(a)) || kucuk(x.musteri?.mava_kodu ?? '').includes(a))
  }), [liste, goster, q, firma, cari, z.uyar]) // eslint-disable-line react-hooks/exhaustive-deps
  const gorunen = tarihli.filter(SEKIL.find(([k]) => k === sekil)![2])
  const secilenler = gorunen.filter((x) => secili.has(x.id))
  const sec = (id: number) => setSecili((s) => { const y = new Set(s); if (!y.delete(id)) y.add(id); return y })
  // Siparişlerdeki gibi: seçili satıra sağ tıklanırsa seçililerin hepsi, değilse yalnız o tahsilat
  const menulu = menu ? (secili.has(menu.x.id) ? secilenler : [menu.x]) : [], gidecek = menulu.filter((x) => !islendi(x))
  const topla = (l: Tah[]) => l.reduce((t, x) => t + (x.yontem === 'iade' ? -1 : 1) * Number(x.tutar), 0)

  const elle = async (isle: boolean) => {
    if (!firma) return setHata('Arniva firması bilinmiyor. Aktarıcının kurulu olduğu bilgisayarda bu sayfayı bir kez açın.')
    const l = secilenler.filter((x) => (isle ? !islendi(x) : gon(x)?.durum === 'elle'))
    if (!l.length) return setHata(isle ? 'Seçilenlerin hepsi zaten işlenmiş.' : 'Seçilenlerde "elle işlendi" işareti olan yok.')
    if (!confirm(isle ? `${l.length} tahsilat (${tl(topla(l))}) Arniva'ya elle işlendi olarak işaretlensin mi?\n\nArniva'ya girdiğinizden emin olun; işaretlenenler "işlenmeyenler" listesinden düşer.` : `${l.length} tahsilatın "elle işlendi" işareti kaldırılsın mı?`)) return
    setBekle(true)
    const { error } = isle
      ? await sb.from('arniva_tahsilat').upsert(l.map((x) => ({ firma, tahsilat_id: x.id, durum: 'elle', tutar: x.tutar, mesaj: null, zaman: new Date().toISOString() })), { onConflict: 'firma,tahsilat_id' })
      : await sb.from('arniva_tahsilat').delete().eq('firma', firma).eq('durum', 'elle').in('tahsilat_id', l.map((x) => x.id))
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setMesaj(`${l.length} tahsilat: ${isle ? 'elle işlendi olarak işaretlendi' : 'işaret kaldırıldı'}`); setSecili(new Set()); yenile()
  }

  return <>
    <div className="k-arac">
      <button className="k-btn turuncu" disabled={!secilenler.some((x) => !islendi(x))} onClick={() => setPencere(secilenler.filter((x) => !islendi(x)))}>Arniva'ya Gönder</button>
      <button className="k-btn mavi" disabled={bekle || !secilenler.some((x) => !islendi(x))} onClick={() => elle(true)} title="Arniva'ya elle girdiğiniz tahsilatları işaretler">Elle İşlendi</button>
      <button className="k-btn beyaz" disabled={bekle || !secilenler.some((x) => gon(x)?.durum === 'elle')} onClick={() => elle(false)}>İşareti Kaldır</button>
      {secilenler.length > 0 && <b>{secilenler.length} seçili · {tl(topla(secilenler))}</b>}
      {z.dolu && <button className="k-btn turuncu" onClick={z.temizle}>✕ Süzgeci Temizle</button>}
      <div className="k-sekil" role="group" aria-label="Ödeme şekli" style={{ marginLeft: 'auto' }}>
        {SEKIL.map(([k, ad, f]) => <button key={k} className={sekil === k ? 'acik' : ''} aria-pressed={sekil === k} onClick={() => { setSekil(k); setSecili(new Set()) }}>{ad} <small>({tarihli.filter(f).length})</small></button>)}
      </div>
    </div>
    <div className="k-liste">
      <table className="k-tablo">
        <thead><tr>
          <th className="k-isaret"><input type="checkbox" aria-label="Hepsini seç" checked={gorunen.length > 0 && secilenler.length === gorunen.length} onChange={(e) => setSecili(new Set(e.target.checked ? gorunen.map((x) => x.id) : []))} /></th>
          {kolonlar.map((c) => <th key={c.k}>{c.ad}</th>)}
        </tr>{z.satir(liste ?? [])}</thead>
        <tbody>
          {gorunen.map((x) => {
            const g = gon(x), c = x.musteri_id != null ? cari[x.musteri_id] : undefined
            return <tr key={x.id} className={`tikla ${islendi(x) ? 'd-teslim' : ''} ${secili.has(x.id) ? 'secili' : ''}`} onClick={() => sec(x.id)} onContextMenu={(e) => { e.preventDefault(); setMenu({ yer: { x: e.clientX, y: e.clientY }, x }) }}>
              <td className="k-isaret"><input type="checkbox" aria-label={`${adSoyad(x.musteri ?? {})} tahsilatını seç`} checked={secili.has(x.id)} onClick={(e) => e.stopPropagation()} onChange={() => sec(x.id)} /></td>
              <td>{tarih(x.zaman)} {saat(x.zaman)}</td>
              <td>{adSoyad(x.musteri ?? {})}</td>
              <td>{c ? <><b>{c.kodu}</b> <small>{c.adi}</small></> : <small className="k-gri-yazi">Eşleşmedi</small>}</td>
              <td>{buyuk(x.plasiyer?.ad ?? 'Merkez')}</td>
              <td>{tahYontem(x)}</td><td>{x.pos?.ad ?? (x.vade ? tarih(x.vade) : '')}</td>
              <td style={{ textAlign: 'right', fontWeight: 700 }}>{x.yontem === 'iade' ? '−' : ''}{tl(x.tutar)}</td>
              <td>{[x.makbuz_no && `Makbuz ${x.makbuz_no}`, x.aciklama].filter(Boolean).join(' · ')}</td>
              <td>{g?.durum === 'gitti' ? <b className="k-yesil-yazi">✓ Arniva {g.fisno}</b> : g?.durum === 'elle' ? <b className="k-yesil-yazi">✓ Elle işlendi</b> : g?.durum === 'hata' ? <span className="k-kirmizi-yazi">Hata: {g.mesaj}</span> : 'İşlenmedi'}</td>
            </tr>
          })}
          {!gorunen.length && <tr><td colSpan={10} style={{ padding: 18 }}>{liste ? 'Bu süzgece uyan tahsilat yok.' : 'Yükleniyor…'}</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="k-toplam k-tah-toplam">
      <span>{gorunen.length} tahsilat <small className="k-ipucu">Sağ tıkla: gönder</small></span>
      {SEKIL.slice(1).map(([k, ad, f]) => <span key={k}>{ad}: {tl(topla(tarihli.filter(f)))}</span>)}
      <span>Toplam: {tl(topla(tarihli))}</span>
    </div>
    {menu && <SagTik key={`${menu.x.id}-${menu.yer.x}-${menu.yer.y}`} yer={menu.yer} kapat={() => setMenu(null)} baslik={menulu.length > 1 ? `Seçili ${menulu.length} tahsilat` : `${adSoyad(menu.x.musteri ?? {})} · ${tl(menu.x.tutar)}`}
      secenekler={[{ ad: !gidecek.length ? (gon(menu.x)?.durum === 'elle' ? '✓ Elle işlendi' : "✓ Arniva'ya işlenmiş") : gidecek.length > 1 ? `Arniva'ya Gönder (${gidecek.length} tahsilat)` : "Arniva'ya Gönder", kapali: !gidecek.length, yap: () => setPencere(gidecek) }]} />}
    {pencere && <ArnivaTahsilatPencere liste={pencere} kapat={(d) => { setPencere(null); if (d) yenile() }} />}
  </>
}
