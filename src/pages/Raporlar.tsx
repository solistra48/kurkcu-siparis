import { useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { saat, hataMetni, tl, tarih, buyuk } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import YonetimRaporu from './YonetimRaporu'
import TahsilatRaporu from './TahsilatRaporu'
import StokSatis from './StokSatis'
import MusteriAramalari from './MusteriAramalari'

type Satis = { grup: string; urun_id: number; urun: string; adet: number; tutar: number; siparis_sayisi: number; bos_alinan: number; depozitli: number; emanet: number; arizali: number }
type Pers = { plasiyer_id: number; ad: string; tur: string; gun_sayisi: number; teslim_sayisi: number; tup_adet: number; su_adet: number; diger_adet: number; ciro: number; nakit: number; kart: number; havale: number; cari: number; tahsilat: number; masraf: number; ort_dk: number | null; gec_45: number; mava?: boolean }
type Alan = { ad: string; siparis_sayisi: number; teslim_sayisi: number; iptal_sayisi: number; ciro: number }

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const ayAraligi = (ay: string) => { // "2026-12" → [ilk gün, son gün]
  const [y, m] = ay.split('-').map(Number)
  const son = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [`${ay}-01`, `${ay}-${String(son).padStart(2, '0')}`] as const
}
const oncekiAy = (ay: string) => { const [y, m] = ay.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}` }
const ayAdi = (ay: string) => `${AYLAR[Number(ay.slice(5)) - 1]} ${ay.slice(0, 4)}`
const n = (x: unknown) => Number(x ?? 0)
// 2026 satışları MAVA'dan yüklendi ve ayrı tabloda durur (mava_… sorguları); yeni programın satışlarıyla burada birleşir
const MAVA_SON = '2026-12-31'
const mavaSatis = async (bas: string, bit: string, plasiyer: number | null, l: Satis[]): Promise<Satis[]> => {
  if (bas > MAVA_SON) return l
  const { data, error } = await sb.rpc('mava_urun_ozet', { p_bas: bas, p_bit: bit, p_plasiyer: plasiyer })
  if (error) throw error
  const sonuc = l.map((x) => ({ ...x }))
  ;((data ?? []) as Satis[]).forEach((x, i) => {
    const o = sonuc.find((y) => y.urun_id === x.urun_id && y.urun === x.urun)
    if (o) { o.adet = n(o.adet) + n(x.adet); o.tutar = n(o.tutar) + n(x.tutar); o.siparis_sayisi += x.siparis_sayisi }
    else sonuc.push({ ...x, urun_id: x.urun_id && !sonuc.some((y) => y.urun_id === x.urun_id) ? x.urun_id : -1 - i, bos_alinan: 0, depozitli: 0, emanet: 0, arizali: 0 })
  })
  return sonuc
}
const mavaPers = async (bas: string, bit: string, l: Pers[]): Promise<Pers[]> => {
  if (bas > MAVA_SON) return l
  const { data, error } = await sb.rpc('mava_personel_ozet', { p_bas: bas, p_bit: bit })
  if (error) throw error
  const m = (data ?? []) as (Pers & { kisi: string })[]
  if (!m.length) return l
  const ozet = (x: Pers) => ({ gun_sayisi: x.gun_sayisi, teslim_sayisi: x.teslim_sayisi, tup_adet: x.tup_adet, su_adet: x.su_adet, diger_adet: x.diger_adet, ciro: x.ciro, mava: true })
  const bulunan = new Set<string>()
  const a = l.map((p) => { const x = m.find((y) => y.kisi === buyuk(p.ad)); if (!x) return { ...p, mava: true }; bulunan.add(x.kisi); return { ...p, ...ozet(x) } })
  const b = m.filter((x) => !bulunan.has(x.kisi)).map((x, i) => ({ plasiyer_id: -1 - i, ad: x.kisi, tur: 'plasiyer', nakit: 0, kart: 0, havale: 0, cari: 0, tahsilat: 0, masraf: 0, ort_dk: null, gec_45: 0, ...ozet(x) }))
  return [...a, ...b].sort((x, y) => n(y.ciro) - n(x.ciro))
}
const adetYaz = (x: unknown) => n(x).toLocaleString('tr-TR', { maximumFractionDigits: 2 })

export default function Raporlar({ yonetici, alt, setAlt }: { yonetici: boolean; alt: string; setAlt: (s: string) => void }) {
  const sekme = ['tahsilat', 'satis', 'personel', 'arama'].includes(alt) ? alt : 'yonetim'
  const setSekme = setAlt
  const [ozet, setOzet] = useState(false)
  return (
    <main className="sayfa" style={{ maxWidth: sekme === 'satis' && !ozet ? 1800 : 1200, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 20, marginRight: 'auto' }}>Raporlar</h1>
        <div className="secim" style={{ minWidth: 760 }}>
          <button className={sekme === 'yonetim' ? 'acik' : ''} onClick={() => setSekme('yonetim')}>Yönetim Raporu</button>
          <button className={sekme === 'tahsilat' ? 'acik' : ''} onClick={() => setSekme('tahsilat')}>Tahsilat Raporu</button>
          <button className={sekme === 'satis' ? 'acik' : ''} onClick={() => setSekme('satis')}>Stok Satış Raporu</button>
          <button className={sekme === 'personel' ? 'acik' : ''} onClick={() => setSekme('personel')}>Personel Raporu (Aylık)</button>
          <button className={sekme === 'arama' ? 'acik' : ''} onClick={() => setSekme('arama')}>Müşteri Aramaları</button>
        </div>
      </div>
      {sekme === 'yonetim' ? <YonetimRaporu yonetici={yonetici} /> : sekme === 'tahsilat' ? <TahsilatRaporu /> : sekme === 'satis' ? (ozet ? <UrunToplamlari listeyeDon={() => setOzet(false)} /> : <StokSatis ozeteGec={() => setOzet(true)} />) : sekme === 'arama' ? <MusteriAramalari /> : <PersonelRaporu />}
    </main>
  )
}

// Aynı satışların ürün başına toplamı; boş, depozitli, emanet ve arızalı adetleriyle
function UrunToplamlari({ listeyeDon }: { listeyeDon: () => void }) {
  const [bas, setBas] = useState(bugun().slice(0, 8) + '01')
  const [bit, setBit] = useState(bugun())
  const [plasiyer, setPlasiyer] = useState<number | ''>('')
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [veri, setVeri] = useState<Satis[] | null>(null)
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('plasiyer').select('id, ad').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPlasiyerler(data ?? [])) }, [])
  useEffect(() => {
    let iptal = false // tarih değişince eski sorgunun geç gelen cevabı yazılmasın
    setVeri(null); setHata('')
    void (async () => {
      try {
        const { data, error } = await sb.rpc('stok_satis_raporu', { p_bas: bas, p_bit: bit, p_plasiyer: plasiyer || null })
        if (error) throw error
        const l = await mavaSatis(bas, bit, plasiyer || null, (data ?? []) as Satis[])
        if (!iptal) setVeri(l)
      } catch (e) { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)); setVeri([]) } }
    })()
    return () => { iptal = true }
  }, [bas, bit, plasiyer])
  const gruplar = useMemo(() => {
    const m = new Map<string, Satis[]>()
    for (const s of veri ?? []) m.set(s.grup, [...(m.get(s.grup) ?? []), s])
    return [...m]
  }, [veri])
  const toplam = (veri ?? []).reduce((t, s) => t + n(s.tutar), 0)
  const hizli = (b: string, e: string) => { setBas(b); setBit(e) }
  const buAy = bugun().slice(0, 7)
  const excel = () => tabloExcel(`stok-satis-${bas}-${bit}`, `Stok satış raporu ${tarih(bas)} – ${tarih(bit)}${plasiyer ? ' · ' + plasiyerler.find((p) => p.id === plasiyer)?.ad : ''}`,
    ['Grup', 'Ürün', 'Adet', 'Tutar', 'Ort. fiyat', 'Sipariş', 'Boş alınan', 'Depozitli', 'Emanet', 'Arızalı'],
    (veri ?? []).map((s) => [s.grup, s.urun, n(s.adet), n(s.tutar), n(s.adet) ? Math.round(n(s.tutar) / n(s.adet) * 100) / 100 : 0, s.siparis_sayisi, n(s.bos_alinan), n(s.depozitli), n(s.emanet), n(s.arizali)]))
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
        <button className="dugme" onClick={() => hizli(bugun(), bugun())}>Bugün</button>
        <button className="dugme" onClick={() => hizli(...ayAraligi(buAy))}>Bu Ay</button>
        <button className="dugme" onClick={() => hizli(...ayAraligi(oncekiAy(buAy)))}>Geçen Ay</button>
        <select className="giris-kutu" style={{ width: 'auto' }} value={plasiyer} onChange={(e) => setPlasiyer(Number(e.target.value) || '')} aria-label="Plasiyer">
          <option value="">Tüm Plasiyerler</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}
        </select>
        <button className="dugme" style={{ marginLeft: 'auto' }} onClick={listeyeDon}>← Satış Listesi</button>
        <button className="dugme ana" disabled={!veri?.length} onClick={excel}>Excel</button>
      </div>
      <p className="soluk" style={{ margin: 0 }}>Teslim edilen siparişlerden, teslim tarihine göre.{bas <= MAVA_SON && ' 2026 satışları MAVA raporlarından gelir; o satışlarda boş, depozitli, emanet ve arızalı adedi yazmaz.'}{bas <= MAVA_SON && plasiyer ? ' MAVA’da plasiyeri okunmayan satışlar bu toplama girmez.' : ''}</p>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!veri ? <p>Yükleniyor…</p> : !veri.length ? <p className="soluk">Bu aralıkta satış yok.</p> : (
        <table className="liste">
          <thead><tr><th>Ürün</th><th style={{ textAlign: 'right' }}>Adet</th><th style={{ textAlign: 'right' }}>Tutar</th><th style={{ textAlign: 'right' }}>Ort. fiyat</th><th style={{ textAlign: 'right' }}>Sipariş</th><th style={{ textAlign: 'right' }}>Boş alınan</th><th style={{ textAlign: 'right' }}>Depozitli</th><th style={{ textAlign: 'right' }}>Emanet</th><th style={{ textAlign: 'right' }}>Arızalı</th></tr></thead>
          <tbody>
            {gruplar.map(([g, l]) => {
              const gt = l.reduce((t, s) => t + n(s.tutar), 0), ga = l.reduce((t, s) => t + n(s.adet), 0)
              return [
                <tr key={g} style={{ background: 'var(--zemin2)', fontWeight: 700 }}><td>{g}</td><td style={{ textAlign: 'right' }}>{adetYaz(ga)}</td><td style={{ textAlign: 'right' }}>{tl(gt)}</td><td colSpan={6} /></tr>,
                ...l.map((s) => (
                  <tr key={s.urun_id}>
                    <td style={{ paddingLeft: 18 }}>{s.urun}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.adet)}</td>
                    <td style={{ textAlign: 'right' }}>{tl(s.tutar)}</td>
                    <td style={{ textAlign: 'right' }}>{n(s.adet) ? tl(n(s.tutar) / n(s.adet)) : ''}</td>
                    <td style={{ textAlign: 'right' }}>{s.siparis_sayisi}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.bos_alinan) === '0' ? '' : adetYaz(s.bos_alinan)}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.depozitli) === '0' ? '' : adetYaz(s.depozitli)}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.emanet) === '0' ? '' : adetYaz(s.emanet)}</td>
                    <td style={{ textAlign: 'right' }}>{adetYaz(s.arizali) === '0' ? '' : adetYaz(s.arizali)}</td>
                  </tr>
                )),
              ]
            })}
            <tr style={{ fontWeight: 800, borderTop: '2px solid var(--yazi)' }}><td>TOPLAM</td><td /><td style={{ textAlign: 'right' }}>{tl(toplam)}</td><td colSpan={6} /></tr>
          </tbody>
        </table>
      )}
    </div>
  )
}

type MolaSatir = { id: number; gun: string; basladi: string; bitis: string; bitti: string | null; biriken: number | null; plasiyer: { ad: string } | null }
// Personel raporunun altında: kim, hangi gün, kaçta yemeğe çıktı ve kaç dakika sürdü
function YemekMolalari({ ay }: { ay: string }) {
  const [liste, setListe] = useState<MolaSatir[] | null>(null)
  const [kim, setKim] = useState('')
  const [hata, setHata] = useState('')
  useEffect(() => {
    const [b, e] = ayAraligi(ay)
    setListe(null); setHata('')
    sb.from('yemek_molasi').select('id, gun, basladi, bitis, bitti, biriken, plasiyer:plasiyer_id(ad)').gte('gun', b).lte('gun', e).order('basladi', { ascending: false }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)) }
      setListe((data ?? []) as unknown as MolaSatir[])
    })
  }, [ay])
  const sure = (m: MolaSatir) => Math.max(0, Math.round((Math.min(new Date(m.bitti ?? m.bitis).getTime(), Date.now()) - new Date(m.basladi).getTime()) / 60000))
  const suruyor = (m: MolaSatir) => !m.bitti && new Date(m.bitis).getTime() > Date.now()
  const iptal = (m: MolaSatir) => !!m.bitti && sure(m) < 1 // yanlışlıkla açılıp hemen iptal edilen mola sayılmaz
  const adlar = [...new Set((liste ?? []).map((m) => m.plasiyer?.ad ?? ''))].sort((a, b) => a.localeCompare(b, 'tr'))
  const secili = kim && adlar.includes(kim) ? kim : ''
  const l = (liste ?? []).filter((m) => !secili || m.plasiyer?.ad === secili)
  const ozet = adlar.filter((a) => !secili || a === secili).map((ad) => { const x = l.filter((m) => m.plasiyer?.ad === ad && !iptal(m)); return { ad, gun: new Set(x.map((m) => m.gun)).size, sayi: x.length, dk: x.reduce((t, m) => t + sure(m), 0) } })
  const saatDk = (dk: number) => (dk < 60 ? `${dk} dk` : `${Math.floor(dk / 60)} sa${dk % 60 ? ` ${dk % 60} dk` : ''}`)
  const sag = { textAlign: 'right' as const }
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>🍽 Yemek Molaları · {ayAdi(ay)}</h2>
        {adlar.length > 1 && <select className="giris-kutu" style={{ width: 'auto' }} aria-label="Mola plasiyeri" value={secili} onChange={(e) => setKim(e.target.value)}><option value="">Tüm Personel</option>{adlar.map((a) => <option key={a}>{a}</option>)}</select>}
        <button className="dugme ana" style={{ marginLeft: 'auto' }} disabled={!l.length} onClick={() => tabloExcel(`yemek-molalari-${ay}`, `Yemek molaları · ${ayAdi(ay)}`, ['Tarih', 'Personel', 'Başladı', 'Bitti', 'Süre (dk)', 'Biriken sipariş'],
          l.map((m) => [tarih(m.basladi), m.plasiyer?.ad ?? '', saat(m.basladi), suruyor(m) ? 'Sürüyor' : iptal(m) ? 'İptal' : saat(m.bitti ?? m.bitis), sure(m), m.biriken ?? 0]))}>Excel</button>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!liste ? <p>Yükleniyor…</p> : !l.length ? <p className="soluk">Bu ay yemek molası kaydı yok.</p> : (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', alignItems: 'start' }}>
          <table className="liste">
            <thead><tr><th>Personel</th><th style={sag}>Gün</th><th style={sag}>Mola sayısı</th><th style={sag}>Toplam süre</th></tr></thead>
            <tbody>{ozet.map((o) => <tr key={o.ad}><td><b>{o.ad}</b></td><td style={sag}>{o.gun}</td><td style={sag}>{o.sayi}</td><td style={sag}>{saatDk(o.dk)}</td></tr>)}</tbody>
          </table>
          <div style={{ maxHeight: 420, overflow: 'auto' }}>
            <table className="liste">
              <thead><tr><th>Tarih</th><th>Personel</th><th style={sag}>Başladı</th><th style={sag}>Bitti</th><th style={sag}>Süre</th><th style={sag}>Biriken sipariş</th></tr></thead>
              <tbody>{l.map((m) => <tr key={m.id}><td>{tarih(m.basladi)}</td><td>{m.plasiyer?.ad}</td><td style={sag}>{saat(m.basladi)}</td><td style={sag}>{suruyor(m) ? <b style={{ color: 'var(--turuncu)' }}>Sürüyor</b> : iptal(m) ? <span className="soluk">İptal</span> : saat(m.bitti ?? m.bitis)}</td><td style={sag}>{saatDk(sure(m))}</td><td style={sag}>{m.biriken ?? ''}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

type Giris = { plasiyer_id: number; gun: string; ilk: string }
// Plasiyerlerin uygulamaya her gün ilk girdiği saat: satırlar günler, sütunlar kişiler
function IlkGirisler({ ay }: { ay: string }) {
  const [liste, setListe] = useState<Giris[] | null>(null)
  const [kisiler, setKisiler] = useState<{ id: number; ad: string }[]>([])
  const [hata, setHata] = useState('')
  useEffect(() => {
    let iptal = false
    const [b, e] = ayAraligi(ay)
    setListe(null); setHata('')
    Promise.all([sb.from('uygulama_giris').select('plasiyer_id, gun, ilk').gte('gun', b).lte('gun', e).order('gun', { ascending: false }), sb.from('plasiyer').select('id, ad').order('ad')]).then(([g, p]) => {
      if (iptal) return
      const err = g.error ?? p.error
      if (err) { hataKaydet(err); setHata(hataMetni(err)) }
      setListe((g.data ?? []) as Giris[]); setKisiler((p.data ?? []) as { id: number; ad: string }[])
    })
    return () => { iptal = true }
  }, [ay])
  const l = liste ?? [], gunler = [...new Set(l.map((x) => x.gun))], kim = kisiler.filter((k) => l.some((x) => x.plasiyer_id === k.id))
  const ilk = (g: string, id: number) => { const x = l.find((y) => y.gun === g && y.plasiyer_id === id); return x ? saat(x.ilk) : '–' }
  const gunAd = (g: string) => new Date(`${g}T12:00:00+03:00`).toLocaleDateString('tr-TR', { weekday: 'short' })
  const orta = { textAlign: 'center' as const, whiteSpace: 'nowrap' as const }
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>☀ Uygulamaya İlk Giriş · {ayAdi(ay)}</h2>
        <button className="dugme ana" style={{ marginLeft: 'auto' }} disabled={!l.length} onClick={() => tabloExcel(`ilk-girisler-${ay}`, `Uygulamaya ilk giriş · ${ayAdi(ay)}`, ['Tarih', ...kim.map((k) => k.ad)], gunler.map((g) => [tarih(g), ...kim.map((k) => ilk(g, k.id))]))}>Excel</button>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!liste ? <p>Yükleniyor…</p> : !l.length ? !hata && <p className="soluk">Bu ay giriş kaydı yok.</p> : (
        <div style={{ overflow: 'auto', maxHeight: 420 }}>
          <table className="liste">
            <thead><tr><th>Tarih</th>{kim.map((k) => <th key={k.id} style={orta}>{k.ad}</th>)}</tr></thead>
            <tbody>{gunler.map((g) => <tr key={g}><td style={{ whiteSpace: 'nowrap' }}>{tarih(g)} <span className="soluk">{gunAd(g)}</span></td>{kim.map((k) => <td key={k.id} style={orta}>{ilk(g, k.id)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
      <small className="soluk">Sabah 05:00'ten sonraki ilk açılış yazılır.</small>
    </div>
  )
}

function PersonelRaporu() {
  const [ay, setAy] = useState(bugun().slice(0, 7))
  const [veri, setVeri] = useState<Pers[] | null>(null)
  const [onceki, setOnceki] = useState<Pers[]>([])
  const [alanlar, setAlanlar] = useState<Alan[]>([])
  const [hata, setHata] = useState('')
  useEffect(() => {
    const [b, e] = ayAraligi(ay), [ob, oe] = ayAraligi(oncekiAy(ay))
    let iptal = false
    setVeri(null); setHata('')
    Promise.all([
      sb.rpc('personel_raporu', { p_bas: b, p_bit: e }),
      sb.rpc('personel_raporu', { p_bas: ob, p_bit: oe }),
      sb.rpc('siparis_alan_raporu', { p_bas: b, p_bit: e }),
    ]).then(async ([a, o, s]) => {
      const err = a.error ?? o.error ?? s.error
      if (err) throw err
      const [v, on] = await Promise.all([mavaPers(b, e, (a.data ?? []) as Pers[]), mavaPers(ob, oe, (o.data ?? []) as Pers[])])
      if (!iptal) { setVeri(v); setOnceki(on); setAlanlar((s.data ?? []) as Alan[]) }
    }).catch((err) => { if (!iptal) { hataKaydet(err); setHata(hataMetni(err)); setVeri([]); setOnceki([]); setAlanlar([]) } })
    return () => { iptal = true }
  }, [ay])
  const satanlar = (veri ?? []).filter((p) => p.tur !== 'tahsilatci' || n(p.tahsilat))
  const toplamCiro = satanlar.reduce((t, p) => t + n(p.ciro), 0)
  const mava = satanlar.some((p) => p.mava)
  // Plasiyeri okunmayan satış olan ayda kişilerin cirosu eksiktir, önceki ayla karşılaştırma yanıltır
  const belirsiz = [...(veri ?? []), ...onceki].some((p) => p.ad === 'PLASİYER BELİRSİZ')
  const fark = (p: Pers) => {
    if (p.plasiyer_id < 0 || belirsiz) return null
    const o = onceki.find((x) => x.plasiyer_id === p.plasiyer_id)
    if (!o || !n(o.ciro)) return null
    return Math.round(((n(p.ciro) - n(o.ciro)) / n(o.ciro)) * 100)
  }
  const excel = () => tabloExcel(`personel-raporu-${ay}`, `Personel raporu · ${ayAdi(ay)}`,
    ['Personel', 'Çalıştığı gün', 'Teslim', 'Tüp adet', 'Su adet', 'Diğer adet', 'Ciro', 'Ciro payı %', 'Nakit', 'Kart', 'Havale', 'Veresiye (cari)', 'Tahsilat', 'Masraf', 'Net katkı (ciro − masraf)', 'Ort. süre dk', '45 dk üstü', 'Önceki aya göre %'],
    satanlar.map((p) => [p.ad, p.gun_sayisi, p.teslim_sayisi, n(p.tup_adet), n(p.su_adet), n(p.diger_adet), n(p.ciro), toplamCiro ? Math.round(n(p.ciro) / toplamCiro * 1000) / 10 : 0, ...(p.mava ? [null, null, null, null, null, null, null] : [n(p.nakit), n(p.kart), n(p.havale), n(p.cari), n(p.tahsilat), n(p.masraf), n(p.ciro) - n(p.masraf)]), p.ort_dk, p.gec_45, fark(p)]))
  const sag = { textAlign: 'right' as const }
  return (
    <>
      <div className="kart">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="month" className="giris-kutu" style={{ width: 'auto' }} value={ay} max={bugun().slice(0, 7)} onChange={(e) => e.target.value && setAy(e.target.value)} aria-label="Ay" />
          <button className="dugme" onClick={() => setAy(oncekiAy(ay))}>‹ Önceki Ay</button>
          <b style={{ marginLeft: 8 }}>{ayAdi(ay)}</b>
          <span className="soluk">· toplam ciro {tl(toplamCiro)}</span>
          <button className="dugme ana" style={{ marginLeft: 'auto' }} disabled={!satanlar.length} onClick={excel}>Excel</button>
        </div>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {!veri ? <p>Yükleniyor…</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="liste">
              <thead><tr>
                <th>Plasiyer</th><th style={sag}>Gün</th><th style={sag}>Teslim</th><th style={sag}>Tüp</th><th style={sag}>Su</th>
                <th style={sag}>Ciro</th><th style={sag}>Pay</th><th style={sag}>Nakit</th><th style={sag}>Kart</th><th style={sag}>Veresiye</th>
                <th style={sag}>Tahsilat</th><th style={sag}>Masraf</th><th style={sag}>Net katkı</th><th style={sag}>Ort. süre</th><th style={sag}>45 dk+</th><th style={sag}>Önceki ay</th>
              </tr></thead>
              <tbody>
                {satanlar.map((p) => {
                  const f = fark(p)
                  return (
                    <tr key={p.plasiyer_id}>
                      <td><b>{buyuk(p.ad)}</b>{p.tur !== 'plasiyer' && <small className="soluk"> · {p.tur === 'arac' ? 'araç' : 'tahsilatçı'}</small>}</td>
                      <td style={sag}>{p.gun_sayisi || ''}</td><td style={sag}>{p.teslim_sayisi || ''}</td>
                      <td style={sag}>{adetYaz(p.tup_adet)}</td><td style={sag}>{adetYaz(p.su_adet)}</td>
                      <td style={{ ...sag, fontWeight: 700 }}>{tl(p.ciro)}</td>
                      <td style={sag}>{toplamCiro ? `%${(n(p.ciro) / toplamCiro * 100).toFixed(1)}` : ''}</td>
                      <td style={sag}>{p.mava ? '–' : tl(p.nakit)}</td><td style={sag}>{p.mava ? '–' : tl(n(p.kart) + n(p.havale))}</td><td style={sag}>{p.mava ? '–' : tl(p.cari)}</td>
                      <td style={sag}>{p.mava ? '–' : tl(p.tahsilat)}</td><td style={sag}>{p.mava ? '–' : tl(p.masraf)}</td>
                      <td style={{ ...sag, fontWeight: 700 }}>{p.mava ? '–' : tl(n(p.ciro) - n(p.masraf))}</td>
                      <td style={sag}>{p.ort_dk != null ? `${p.ort_dk} dk` : ''}</td><td style={sag}>{p.gec_45 || ''}</td>
                      <td style={{ ...sag, color: f == null ? undefined : f >= 0 ? 'var(--yesil)' : 'var(--kirmizi)' }}>{f == null ? '–' : `${f >= 0 ? '▲' : '▼'} %${Math.abs(f)}`}</td>
                    </tr>
                  )
                })}
                {!satanlar.length && <tr><td colSpan={16} className="soluk">Bu ay kayıt yok.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <small className="soluk">Ciro: teslim edilen siparişler. Net katkı: ciro eksi plasiyerin girdiği masraflar. Önceki ay: ciroya göre değişim.</small>
        {(mava || belirsiz) && <div className="uyari">
          {mava && <div>{ayAdi(ay)} satışları MAVA raporlarından gelir. Ödeme şekli, tahsilat, masraf ve süre bilgisi yoktur.</div>}
          {belirsiz && <div>Bu ayın ya da önceki ayın bazı satışlarında plasiyer okunmuyor (PLASİYER BELİRSİZ). O ayda kişilerin toplamı olduğundan düşük çıkar, bu yüzden önceki ayla karşılaştırma yapılmaz.</div>}
        </div>}
      </div>
      <IlkGirisler ay={ay} />
      <YemekMolalari ay={ay} />
      <div className="kart">
        <h2 style={{ fontSize: 16, margin: 0 }}>Sipariş Alan Personel · {ayAdi(ay)}</h2>
        {!alanlar.length ? <p className="soluk">Bu ay sipariş kaydı yok.</p> : (
          <table className="liste">
            <thead><tr><th>Personel</th><th style={sag}>Aldığı sipariş</th><th style={sag}>Teslim edilen</th><th style={sag}>İptal</th><th style={sag}>Teslim edilenlerin cirosu</th></tr></thead>
            <tbody>{alanlar.map((a) => <tr key={a.ad}><td><b>{a.ad}</b></td><td style={sag}>{a.siparis_sayisi}</td><td style={sag}>{a.teslim_sayisi}</td><td style={sag}>{a.iptal_sayisi || ''}</td><td style={sag}>{tl(a.ciro)}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </>
  )
}
