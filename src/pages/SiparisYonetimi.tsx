import { birlestir, siparisIzle } from '../lib/canli'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { pencereVar, useTuslar } from '../lib/tus'
import { adSoyad, hataMetni, saat, tarih, tl } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import { EmanetBirak } from '../components/Emanet'
import FisStokAra from '../components/FisStokAra'
import { AdetKutusu, FiyatKutusu } from '../components/SepetKutulari'
import type { Fiyat } from '../lib/useSiparis'
import { TahsilatEkle } from './TahsilatYonetimi'
import './klasik.css'

type Ham = {
  id: number; fis_no: number; durum: string; odeme_durumu: string; belge_tipi: string; olusturuldu: string; teslim_zamani: string | null
  satis_grubu?: { ad: string } | null; notlar: string | null; plasiyer_id: number | null; depo_id: number | null; alan_kullanici: string | null; tip: string | null; musteri_id: number | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null } | null
  plasiyer: { ad: string } | null; depo: { ad: string } | null
  adres: { metin: string | null; tarif: string | null; apartman: string | null; dis_kapi: string | null; ic_kapi: string | null; semt: { ad: string } | null } | null
  satirlar: { id: number; adet: number; birim_fiyat: number; urun_id: number; urun: { kod: string | null; ad: string } | null }[]
  arniva: { firma: string; durum: string; fisno: string | null }[]
}
type Kolon = { k: string; ad: string; sag?: boolean; deger: (x: Ham) => string; sira?: (x: Ham) => number }

const DURUM: Record<string, string> = { yeni: 'Yeni Sipariş', teslim: 'Teslim Edildi', iptal: 'İptal Edildi' }
const ODEME: Record<string, string> = { tahsil_edilecek: 'Tahsil Edilecek', tahsil_edildi: 'Tahsil Edildi', cari: 'Cari' }
const BELGE: Record<string, string> = { belgesiz: 'Belgesiz', yazarkasa: 'YazarKasa', irsaliye: 'İrsaliye', fatura: 'Fatura' }
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const kucuk = (s: string) => s.toLocaleLowerCase('tr-TR')
const tutar = (x: Ham) => x.satirlar.reduce((t, s) => t + Number(s.adet) * Number(s.birim_fiyat), 0)
const sure = (x: Ham) => (x.durum === 'teslim' && x.teslim_zamani ? Math.max(0, Math.round((+new Date(x.teslim_zamani) - +new Date(x.olusturuldu)) / 60000)) : null)
const SECIM = 'id, fis_no, durum, odeme_durumu, belge_tipi, olusturuldu, teslim_zamani, notlar, plasiyer_id, depo_id, alan_kullanici, tip, musteri_id, musteri:musteri_id(ad, soyad, unvan), plasiyer:plasiyer_id(ad), satis_grubu:satis_grubu_id(ad), depo:depo_id(ad), adres:adres_id(metin, tarif, apartman, dis_kapi, ic_kapi, semt(ad)), satirlar:siparis_satir(id, adet, birim_fiyat, urun_id, urun:urun_id(kod, ad)), arniva:arniva_gonderim(firma, durum, fisno)'
const SAYFA = 1000
type Plasiyer = { id: number; ad: string; depo?: { id: number }[] }

// Müşterinin adının üstüne gelince siparişin adresi. Kendi başına durur ki fare gezerken bütün tablo yeniden çizilmesin
function AdresIpucu({ liste }: { liste: Ham[] }) {
  const [ac, setAc] = useState<{ id: number; sol: number; ust: number; alt: number } | null>(null)
  useEffect(() => {
    const gel = (e: Event) => {
      const td = (e.target as Element).closest?.('.k-mava td.s-musteri'), id = Number(td?.parentElement?.getAttribute('data-s'))
      if (!td || !id) return setAc(null)
      const k = td.getBoundingClientRect()
      setAc((o) => (o?.id === id && o.ust === k.top ? o : { id, sol: k.left, ust: k.top, alt: k.bottom }))
    }
    const kapat = () => setAc(null)
    document.addEventListener('mouseover', gel); document.addEventListener('scroll', kapat, true); document.documentElement.addEventListener('mouseleave', kapat)
    return () => { document.removeEventListener('mouseover', gel); document.removeEventListener('scroll', kapat, true); document.documentElement.removeEventListener('mouseleave', kapat) }
  }, [])
  const x = ac && liste.find((y) => y.id === ac.id)
  if (!ac || !x) return null
  const a = x.adres, metin = a && (a.metin || [a.apartman, a.dis_kapi && `No ${a.dis_kapi}`, a.ic_kapi && `Daire ${a.ic_kapi}`].filter(Boolean).join(' · '))
  const yukari = ac.alt > innerHeight - 170 // alttaki satırlarda kutu yukarı açılır
  return (
    <div className="k-adres-ipucu" role="tooltip" style={{ left: Math.max(8, Math.min(ac.sol, innerWidth - 370)), ...(yukari ? { bottom: innerHeight - ac.ust + 4 } : { top: ac.alt + 4 }) }}>
      {a?.semt?.ad && <b>{a.semt.ad.toLocaleUpperCase('tr-TR')}</b>}
      <span>{metin || 'Adres yazılmamış'}</span>
      {a?.tarif && <small>Tarif: {a.tarif}</small>}
    </div>
  )
}

type Cari = { tutar: number; kalan: number }
const odendi = (c: Cari) => c.kalan < 0.01
const depoBul = (l: Plasiyer[], p: number | '' | null) => Math.min(...(l.find((y) => y.id === p)?.depo?.map((d) => d.id) ?? [Infinity])) // plasiyerin kendi deposu

export default function SiparisYonetimi({ siparisAl }: { siparisAl: () => void }) {
  const [bas, setBas] = useState(bugun())
  const [bit, setBit] = useState(bugun())
  const [durum, setDurum] = useState('yeni') // sayfa her açılışta teslim bekleyenlerle başlar
  const [q, setQ] = useState('')
  const [suz, setSuz] = useState<Record<string, string>>({})
  const [sirala, setSirala] = useState<{ k: string; ters: boolean }>({ k: 'tarih', ters: true })
  const [liste, setListe] = useState<Ham[] | null>(null)
  const [secili, setSecili] = useState<Set<number>>(new Set())
  const [acik, setAcik] = useState<number | null>(null)
  const [duzenle, setDuzenle] = useState<Ham | null>(null)
  const [birak, setBirak] = useState<Ham | null>(null)
  const [kisiler, setKisiler] = useState<Record<string, string>>({})
  const [plasiyerler, setPlasiyerler] = useState<Plasiyer[]>([])
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [cari, setCari] = useState<Record<number, Cari>>({}) // yalnız cari siparişler
  const [tahsil, setTahsil] = useState<Ham | null>(null)
  const [mesaj, setMesaj] = useState('')
  const [cariSurum, setCariSurum] = useState(0)

  useEffect(() => {
    // Başka yerden girilen tahsilat da etiketi değiştirir
    let t: ReturnType<typeof setTimeout> | undefined
    const k = sb.channel('siparis-cari').on('postgres_changes', { event: '*', schema: 'public', table: 'tahsilat' }, () => { t ??= setTimeout(() => { t = undefined; setCariSurum((x) => x + 1) }, 1500) }).subscribe()
    return () => { clearTimeout(t); sb.removeChannel(k) }
  }, [])
  useEffect(() => {
    const idler = (liste ?? []).filter((x) => x.durum === 'teslim' && x.tip !== 'ariza').map((x) => x.id)
    if (!idler.length) { setCari({}); return }
    let iptal = false
    void (async () => {
      const son: Record<number, Cari> = {}
      for (let i = 0; i < idler.length; i += SAYFA) {
        const { data, error } = await sb.rpc('cari_siparis_durumu', { p_siparisler: idler.slice(i, i + SAYFA) })
        if (iptal) return
        if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
        for (const y of (data ?? []) as { siparis_id: number; tutar: number; kalan: number }[]) son[y.siparis_id] = { tutar: Number(y.tutar), kalan: Number(y.kalan) }
      }
      setCari(son)
    })()
    return () => { iptal = true }
  }, [liste, cariSurum])

  useEffect(() => {
    sb.from('personel').select('user_id, ad').then(({ data }) => setKisiler(Object.fromEntries((data ?? []).map((x) => [x.user_id, x.ad]))))
    sb.from('plasiyer').select('id, ad, depo:kendi_depo(id)').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPlasiyerler((data ?? []) as Plasiyer[]))
  }, [])

  const getir = useCallback(async (idler?: number[]) => {
    const hepsi: Ham[] = []
    for (let i = 0; ; i += SAYFA) {
      let s = sb.from('siparis').select(SECIM).gte('olusturuldu', `${bas}T00:00:00+03:00`).lte('olusturuldu', `${bit}T23:59:59.999+03:00`)
      if (durum) s = s.eq('durum', durum)
      if (idler) s = s.in('id', idler)
      const { data, error } = await s.order('id', { ascending: false }).range(i, i + SAYFA - 1)
      if (error) throw error
      hepsi.push(...((data ?? []) as unknown as Ham[]))
      if ((data?.length ?? 0) < SAYFA) return hepsi
    }
  }, [bas, bit, durum])
  const [surum, setSurum] = useState(0)
  const yenile = () => setSurum((x) => x + 1)
  // Süzgeç değişince eski sorgunun geç gelen cevabı yenisinin üstüne yazmasın
  useEffect(() => {
    let iptal = false
    getir().then((l) => { if (!iptal) { setListe(l); setHata('') } }, (e) => { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)) } })
    return () => { iptal = true }
  }, [getir, surum])
  useEffect(() => { setSecili(new Set()); setAcik(null); setListe(null) }, [bas, bit, durum])
  useEffect(() => {
    let iptal = false
    const birak = siparisIzle({ yenile: (o) => {
      if (!o) return yenile()
      getir(o.map((x) => x.id)).then((l) => { if (!iptal) setListe((e) => (e ? birlestir(e, o, l, (a, b) => b.id - a.id) : e)) }, () => { if (!iptal) yenile() })
    } })
    return () => { iptal = true; birak() }
  }, [getir])

  const kolonlar = useMemo<Kolon[]>(() => [
    { k: 'fis', ad: 'FİŞ NO', deger: (x) => String(x.fis_no), sira: (x) => x.fis_no },
    { k: 'tarih', ad: 'TARİH', deger: (x) => `${tarih(x.olusturuldu)} ${saat(x.olusturuldu)}`, sira: (x) => +new Date(x.olusturuldu) },
    { k: 'durum', ad: 'DURUM', deger: (x) => DURUM[x.durum] ?? x.durum },
    { k: 'alan', ad: 'SİPARİŞİ ALAN', deger: (x) => (kisiler[x.alan_kullanici ?? ''] ?? '').toLocaleUpperCase('tr-TR') },
    { k: 'plasiyer', ad: 'PLASİYER', deger: (x) => (x.plasiyer?.ad ?? '').toLocaleUpperCase('tr-TR') },
    { k: 'depo', ad: 'DEPO', deger: (x) => x.depo?.ad ?? '' },
    { k: 'odeme', ad: 'ÖDEME DURUMU', deger: (x) => (x.tip === 'ariza' ? 'Arıza kaydı' : ODEME[x.odeme_durumu] ?? x.odeme_durumu) },
    { k: 'musteri', ad: 'MÜŞTERİ', sag: true, deger: (x) => (x.musteri ? adSoyad(x.musteri).toLocaleUpperCase('tr-TR') : '') },
    { k: 'tutar', ad: 'TUTAR', deger: (x) => String(Math.round(tutar(x) * 100) / 100).replace('.', ','), sira: tutar },
    { k: 'belge', ad: 'BELGE TÜRÜ', deger: (x) => BELGE[x.belge_tipi] ?? x.belge_tipi },
    { k: 'cari', ad: 'CARİ DURUMU', deger: (x) => { const c = cari[x.id]; return !c ? '' : odendi(c) ? 'Cari Ödendi' : `Ödenmedi${c.kalan < c.tutar - 0.009 ? ` · kalan ${tl(c.kalan)}` : ''}` } },
    { k: 'tzaman', ad: 'T. TARİH-SAAT', deger: (x) => (x.durum === 'teslim' && x.teslim_zamani ? `${tarih(x.teslim_zamani)} ${saat(x.teslim_zamani)}` : ''), sira: (x) => +new Date(x.teslim_zamani ?? 0) },
    { k: 'sure', ad: 'T. SÜRESİ', deger: (x) => { const s = sure(x); return s == null ? (x.durum === 'iptal' ? '' : 'Daha teslim edilmedi') : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }, sira: (x) => sure(x) ?? -1 },
  ], [kisiler, cari])

  const gorunen = useMemo(() => {
    const ara = kucuk(q.trim())
    const l = (liste ?? []).filter((x) => kolonlar.every((c) => !suz[c.k]?.trim() || kucuk(c.deger(x)).includes(kucuk(suz[c.k].trim())))
      && (!ara || kolonlar.some((c) => kucuk(c.deger(x)).includes(ara))))
    const c = kolonlar.find((z) => z.k === sirala.k)!
    l.sort((a, b) => (c.sira ? c.sira(a) - c.sira(b) : c.deger(a).localeCompare(c.deger(b), 'tr')) * (sirala.ters ? -1 : 1))
    return l
  }, [liste, q, suz, sirala, kolonlar])
  // İşlemler sadece ekranda görünen seçili satırlara uygulanır
  const secilenler = gorunen.filter((x) => secili.has(x.id))
  const toplam = gorunen.filter((x) => x.durum !== 'iptal').reduce((t, x) => t + tutar(x), 0)

  const sec = (id: number) => setSecili((s) => { const y = new Set(s); if (!y.delete(id)) y.add(id); return y })
  // Satıra tıklamak onu seçer ve içeriğini açar, açık satıra tıklamak kapatıp bırakır; Ctrl ile tıklayınca yalnız seçime eklenir.
  // Çift tıklama elle ölçülür: ilk tıkta üstteki açık içerik kapanınca satırlar kayar, ikinci tık başka satıra denk gelebilir
  const sonTik = useRef<{ x: Ham; t: number; px: number; py: number } | null>(null)
  const ciftTik = (e: MouseEvent) => {
    const o = sonTik.current
    sonTik.current = null
    if (!o || e.ctrlKey || e.metaKey || e.timeStamp - o.t > 500 || Math.abs(e.clientX - o.px) > 5 || Math.abs(e.clientY - o.py) > 5) return
    e.stopPropagation(); getSelection()?.removeAllRanges()
    setGezilen(o.x.id); setSecili(new Set([o.x.id])); setAcik(o.x.id); setDuzenle(o.x)
  }
  const satirTik = (x: Ham, e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey) { setGezilen(x.id); sec(x.id); return }
    if (getSelection()?.toString()) return // yazı kopyalamak için sürüklendi
    sonTik.current = { x, t: e.timeStamp, px: e.clientX, py: e.clientY }
    setGezilen(x.id)
    if (acik === x.id) { setAcik(null); setSecili(new Set()) } else { setAcik(x.id); setSecili(new Set([x.id])) }
  }
  const guncelle = async (idler: number[], alanlar: Record<string, unknown>) => {
    setBekle(true)
    const { error } = await sb.from('siparis').update(alanlar).in('id', idler)
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return false }
    yenile(); return true
  }
  const iptalEt = async () => {
    const l = secilenler.filter((x) => x.durum !== 'iptal')
    if (!l.length) return
    const teslim = l.filter((x) => x.durum === 'teslim').length
    const ad = l.length === 1 ? `${adSoyad(l[0].musteri ?? {})} siparişi (fiş ${l[0].fis_no})` : `Seçili ${l.length} sipariş`
    if (confirm(`${ad} iptal edilsin mi?${teslim ? `\n\nDikkat: ${teslim} tanesi teslim edilmiş. Ürünler depoya döner, teslimde alınan ödeme (onaylanmış olsa da) silinir.` : ''}${l.some((x) => x.arniva.some((a) => a.durum === 'gitti')) ? '\n\nArniva’ya gönderilmiş sipariş var. Oradaki kayıt kendiliğinden silinmez, Arniva’da da iptal edin.' : ''}`) && await guncelle(l.map((x) => x.id), { durum: 'iptal' })) setSecili(new Set())
  }
  // Seçili siparişler başka plasiyere verilir. Teslim ya da iptal olanlar değişmez; depo eski plasiyerinkiyse yenisininkine geçer, elle seçilmişse kalır
  const plasiyerVer = async (p: number) => {
    const ad = plasiyerler.find((y) => y.id === p)?.ad ?? '', acik = secilenler.filter((x) => x.durum === 'yeni'), l = acik.filter((x) => x.plasiyer_id !== p), kapali = secilenler.length - acik.length
    if (!l.length) return setHata(acik.length ? `Seçili siparişler zaten ${ad} üzerinde.` : 'Teslim edilmiş ya da iptal siparişin plasiyeri değişmez.')
    if (!confirm(`${l.length} sipariş ${ad} üzerine geçsin mi?\n\n${l.slice(0, 12).map((x) => `${x.fis_no} · ${adSoyad(x.musteri ?? {})} (${x.plasiyer?.ad ?? 'atanmamış'})`).join('\n')}${l.length > 12 ? `\n… ve ${l.length - 12} sipariş daha` : ''}${kapali ? `\n\n${kapali} teslim edilmiş/iptal sipariş değişmeyecek.` : ''}`)) return
    const yeniDepo = depoBul(plasiyerler, p), gecer = (x: Ham) => Number.isFinite(yeniDepo) && (!x.depo_id || x.depo_id === depoBul(plasiyerler, x.plasiyer_id))
    setBekle(true); setHata('')
    let degisen = 0, e: unknown = null
    for (const [grup, alan] of [[l.filter(gecer), { plasiyer_id: p, depo_id: yeniDepo }], [l.filter((x) => !gecer(x)), { plasiyer_id: p }]] as const) {
      for (let i = 0; i < grup.length && !e; i += 200) {
        const { data, error } = await sb.from('siparis').update(alan).in('id', grup.slice(i, i + 200).map((x) => x.id)).eq('durum', 'yeni').select('id') // o arada teslim edilen değişmez
        if (error) e = error; else degisen += data?.length ?? 0
      }
    }
    setBekle(false); yenile()
    if (e) { hataKaydet(e); setHata(`${hataMetni(e)}${degisen ? ` ${degisen} sipariş değişti, kalanlar değişmedi.` : ''}`) }
    else if (degisen < l.length) setHata(`${l.length - degisen} sipariş o arada teslim ya da iptal edildiği için değişmedi.`)
    else setSecili(new Set())
  }
  const excel = () => {
    const l = secilenler.length ? secilenler : gorunen
    tabloExcel(`siparisler-${bas}-${bit}`, `Siparişler ${tarih(bas)} – ${tarih(bit)}`, kolonlar.map((c) => c.ad), l.map((x) => kolonlar.map((c) => (c.k === 'tutar' ? tutar(x) : c.deger(x)))))
      .catch((e) => { hataKaydet(e); setHata(hataMetni(e)) })
  }

  // Yukarı/aşağı ok satır gezer, Enter içeriğini açıp kapatır; arama kutusundayken de çalışır
  const [gezilen, setGezilen] = useState<number | null>(null)
  const serbest = (e: KeyboardEvent) => !pencereVar() && !(e.target as HTMLElement).closest('button, select, a, textarea, input[type=date], input[type=checkbox]')
  const gez = (d: number) => (e: KeyboardEvent) => {
    if (!serbest(e) || !gorunen.length) return
    e.preventDefault()
    const i = gorunen.findIndex((x) => x.id === gezilen), y = gorunen[i < 0 ? 0 : Math.max(0, Math.min(gorunen.length - 1, i + d))].id
    setGezilen(y); document.querySelector(`tr[data-s="${y}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  useTuslar(true, { ArrowDown: gez(1), ArrowUp: gez(-1), Enter: (e) => { if (serbest(e) && gorunen.some((x) => x.id === gezilen)) { e.preventDefault(); setAcik(acik === gezilen ? null : gezilen) } } })

  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Sipariş Yönetimi</div>
      <div className="k-arac k-tek">
        <button className="k-btn yesil" onClick={siparisAl}>+ Ekle</button>
        <button className="k-btn mavi" disabled={secilenler.length !== 1} onClick={() => setDuzenle(secilenler[0])}>Düzenle</button>
        <button className="k-btn kirmizi" disabled={bekle || !secilenler.some((x) => x.durum !== 'iptal')} onClick={iptalEt}>İptal</button>
        <button className="k-btn beyaz" disabled={secilenler.length !== 1 || secilenler[0].durum !== 'teslim' || secilenler[0].tip === 'ariza'} onClick={() => setBirak(secilenler[0])}>Emanet kaldı</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={excel}>Excel</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => print()}>Yazdır</button>
        <select className="k-btn mavi k-secmeli" title="Önce listeden siparişleri seçin" aria-label="Seçili siparişlerin plasiyerini değiştir" disabled={bekle || !secilenler.some((x) => x.durum === 'yeni')} value="" onChange={(e) => e.target.value && plasiyerVer(Number(e.target.value))}>
          <option value="">Plasiyer değiştir ▾</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
        </select>
        <select className="k-kutu" aria-label="Belge türünü değiştir" disabled={bekle || !secilenler.length} value="" onChange={(e) => e.target.value && guncelle(secilenler.map((x) => x.id), { belge_tipi: e.target.value })}>
          <option value="">Belge Türü…</option>{Object.entries(BELGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="date" className="k-kutu" value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç tarihi" />
        <input type="date" className="k-kutu" value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş tarihi" />
        <select className="k-kutu" value={durum} onChange={(e) => setDurum(e.target.value)} aria-label="Sipariş durumu">
          <option value="">Bütün durumlar</option>{Object.entries(DURUM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="k-btn mavi" onClick={yenile}>Yenile</button>
        <input className="k-kutu k-tek-ara" placeholder="Ara" aria-label="Ara" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      {mesaj && !hata && <div className="k-mesaj tamam" role="status" onClick={() => setMesaj('')}>{mesaj}</div>}
      <div className="k-liste">
        <table className="k-tablo k-mava">
          <thead>
            <tr>
              <th className="k-isaret"><input type="checkbox" aria-label="Hepsini seç" checked={gorunen.length > 0 && secilenler.length === gorunen.length} onChange={(e) => setSecili(new Set(e.target.checked ? gorunen.map((x) => x.id) : []))} /></th>
              {kolonlar.map((c) => <th key={c.k} aria-sort={sirala.k === c.k ? (sirala.ters ? 'descending' : 'ascending') : undefined}>
                <button onClick={() => setSirala((s) => ({ k: c.k, ters: s.k === c.k ? !s.ters : false }))}><span>{c.ad}</span><i aria-hidden="true" className={sirala.k === c.k ? 'var' : undefined}>{sirala.k === c.k ? (sirala.ters ? '▼' : '▲') : '⇅'}</i></button></th>)}
            </tr>
            <tr className="k-suz"><th />{kolonlar.map((c) => <th key={c.k}><input className="k-kutu" placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => setSuz((s) => ({ ...s, [c.k]: e.target.value }))} /></th>)}</tr>
          </thead>
          <tbody onClickCapture={ciftTik}>
            {gorunen.map((x) => (
              <Fragment key={x.id}>
                <tr data-s={x.id} className={`tikla d-${x.durum} ${gezilen === x.id ? 'gezilen' : ''} ${secili.has(x.id) ? 'secili' : ''}`} onClick={(e) => satirTik(x, e)}>
                  <td className="k-isaret" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Fiş ${x.fis_no} seç`} checked={secili.has(x.id)} onChange={() => sec(x.id)} /><button type="button" className="k-ac" aria-label={`Fiş ${x.fis_no} içeriği`} aria-expanded={acik === x.id} onClick={() => { setGezilen(x.id); setAcik(acik === x.id ? null : x.id) }}>{acik === x.id ? '▾' : '▸'}</button></td>
                  {kolonlar.map((c) => <td key={c.k} className={`s-${c.k}`} style={c.sag ? { textAlign: 'right' } : undefined}>{c.k !== 'cari' || !cari[x.id] ? c.deger(x) : odendi(cari[x.id]) ? <span className="k-cari odendi">{c.deger(x)}</span>
                    : <button type="button" className="k-cari" title="Tahsilat girmek için tıklayın" onClick={(e) => { e.stopPropagation(); sonTik.current = null; setMesaj(''); setTahsil(x) }}>{c.deger(x)}</button>}</td>)}
                </tr>
                {acik === x.id && <SatirDetay x={x} kolonlar={kolonlar} />}
              </Fragment>
            ))}
            {!gorunen.length && <tr><td colSpan={kolonlar.length + 1} style={{ padding: 18 }}>{liste ? 'Bu süzgece uyan sipariş yok.' : hata ? 'Liste alınamadı.' : 'Yükleniyor…'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="k-toplam"><span>{gorunen.length} sipariş{liste && gorunen.length !== liste.length ? ` (toplam ${liste.length})` : ''}{secilenler.length > 0 && ` · ${secilenler.length} seçili`}</span><small className="k-ipucu">Satıra tıkla: içeriğini aç · Çift tıkla: düzenle · Ctrl ile tıkla: birden çok seç</small><span>Toplam (iptaller hariç): {tl(toplam)}</span></div>
      <AdresIpucu liste={gorunen} />
      {tahsil?.musteri_id && cari[tahsil.id] && <TahsilatEkle musteri={{ id: tahsil.musteri_id, ad: adSoyad(tahsil.musteri ?? {}) }} siparis={{ id: tahsil.id, fis_no: tahsil.fis_no, kalan: cari[tahsil.id].kalan }} kapat={() => setTahsil(null)} bitti={(m) => { setTahsil(null); setHata(''); setMesaj(m); setCariSurum((v) => v + 1) }} />}
      {birak && <EmanetBirak siparis={birak.id} ad={adSoyad(birak.musteri ?? {})} kapat={() => setBirak(null)} bitti={() => setBirak(null)} />}
      {duzenle && <Duzenle x={duzenle} plasiyerler={plasiyerler} kapat={() => setDuzenle(null)} kaydedildi={() => { setDuzenle(null); setHata(''); yenile() }} />}
    </main>
  )
}

// Listede açılan içerik: ana tablonun kendi sütunlarına yazılır ki tutarlar TUTAR sütununun altına gelsin
function SatirDetay({ x, kolonlar }: { x: Ham; kolonlar: Kolon[] }) {
  const m = kolonlar.findIndex((c) => c.k === 'musteri'), kalan = kolonlar.length - m - 2
  const satir = (k: string | number, ad: ReactNode, birim: ReactNode, t: number) => <tr key={k} className="k-detay k-kalem"><td className="k-isaret" /><td colSpan={m}>{ad}</td><td className="kd-birim">{birim}</td><td className="kd-tutar">{tl(t)}</td><td colSpan={kalan} /></tr>
  const yazi = (k: string, ic: ReactNode) => <tr key={k} className="k-detay k-kalem"><td className="k-isaret" /><td colSpan={kolonlar.length}>{ic}</td></tr>
  return <>
    {x.satirlar.map((s) => satir(s.id, <><b className="kd-adet">{Number(s.adet).toLocaleString('tr-TR')} ×</b><b>{s.urun?.ad}</b></>, Number(s.adet) !== 1 && `tanesi ${tl(s.birim_fiyat)}`, Number(s.adet) * Number(s.birim_fiyat)))}
    {x.satirlar.length > 1 && satir('toplam', <><span className="kd-adet" /><b>Toplam</b></>, null, tutar(x))}
    {x.satis_grubu && yazi('grup', `Mağaza satışı: ${x.satis_grubu.ad}`)}
    {x.notlar && yazi('not', <span className="kd-not"><b>Not:</b> {x.notlar}</span>)}
    {!x.satirlar.length && !x.notlar && yazi('bos', 'Siparişte ürün yok.')}
  </>
}

// Siparişin ürünleri sade liste: adet, ürün, tutar; birden çok alınmışsa birim fiyatı da yazılır
function Detay({ x }: { x: Ham }) {
  return <div className="k-icerik">
    {x.satirlar.length > 0 && <table><tbody>
      {x.satirlar.map((s) => <tr key={s.id}><td className="ki-adet">{Number(s.adet).toLocaleString('tr-TR')} ×</td><td className="ki-urun">{s.urun?.ad}</td><td className="ki-birim">{Number(s.adet) !== 1 && `tanesi ${tl(s.birim_fiyat)}`}</td><td className="ki-tutar">{tl(Number(s.adet) * Number(s.birim_fiyat))}</td></tr>)}
      {x.satirlar.length > 1 && <tr className="ki-toplam"><td /><td className="ki-urun">Toplam</td><td /><td className="ki-tutar">{tl(tutar(x))}</td></tr>}
    </tbody></table>}
    {x.satis_grubu && <p>Mağaza satışı: {x.satis_grubu.ad}</p>}
    {x.notlar && <p className="ki-notu"><b>Not:</b> {x.notlar}</p>}
    {!x.satirlar.length && !x.notlar && 'Siparişte ürün yok.'}
  </div>
}

type DSatir = { urun_id: number; kod: string | null; ad: string; adet: number; fiyat: number; liste: number; elle: boolean; degisti: boolean }

function Duzenle({ x, plasiyerler, kapat, kaydedildi }: { x: Ham; plasiyerler: Plasiyer[]; kapat: () => void; kaydedildi: () => void }) {
  const [plasiyer, setPlasiyer] = useState<number | ''>(x.plasiyer_id ?? '')
  const [belge, setBelge] = useState(x.belge_tipi)
  const [depo, setDepo] = useState<number | ''>(x.depo_id ?? '')
  const [depolar, setDepolar] = useState<{ id: number; ad: string; tur: string }[]>([])
  useEffect(() => { sb.from('depo').select('id, ad, tur').eq('aktif', true).order('ad').then(({ data }) => setDepolar((data ?? []).filter((d) => d.tur !== 'arac' || d.id === x.depo_id))) }, [x.depo_id])
  // Depo plasiyerinkiyse plasiyerle birlikte değişir; elle seçilmişse kalır
  const ilkDepo = (p: number | '') => depoBul(plasiyerler, p)
  const plasiyerSec = (p: number | '') => { if (depo === '' || depo === ilkDepo(plasiyer)) { const d = ilkDepo(p); setDepo(Number.isFinite(d) ? d : '') } setPlasiyer(p) }
  const [notu, setNotu] = useState(x.notlar ?? '')
  const [fiyatlar, setFiyatlar] = useState<Fiyat[]>([])
  const [satirlar, setSatirlar] = useState<DSatir[]>(() => {
    const m = new Map<number, DSatir>()
    for (const s of x.satirlar) {
      const o = m.get(s.urun_id)
      if (o) o.adet += Number(s.adet); else m.set(s.urun_id, { urun_id: s.urun_id, kod: s.urun?.kod ?? null, ad: s.urun?.ad ?? '', adet: Number(s.adet), fiyat: Number(s.birim_fiyat), liste: Number(s.birim_fiyat), elle: false, degisti: false })
    }
    return [...m.values()]
  })
  const [ilk] = useState(() => JSON.stringify(satirlar.map((s) => [s.urun_id, s.adet, s.fiyat])))
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  // Yanlışlıkla teslim edilen sipariş burada yeniden "Yeni Sipariş" yapılır; kaydedince ödeme silinir, ürünler depoya döner, plasiyere bildirim gider
  const [yeniye, setYeniye] = useState(false)
  const bitti = (x.durum === 'teslim' && !yeniye) || x.durum === 'iptal'
  const urunlu = !bitti && x.tip !== 'ariza'
  const secenek: Plasiyer[] = x.plasiyer_id && !plasiyerler.some((p) => p.id === x.plasiyer_id) ? [{ id: x.plasiyer_id, ad: x.plasiyer?.ad ?? '' }, ...plasiyerler] : plasiyerler

  useEffect(() => {
    if (!urunlu || !x.musteri_id) return
    sb.rpc('musteri_fiyatlari', { p_musteri: x.musteri_id }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
      const l = (data ?? []) as Fiyat[]
      setFiyatlar(l)
      // Liste fiyatı bugünkü fiyattır; siparişteki fiyat farklıysa turuncu görünür ama kendiliğinden değişmez
      setSatirlar((y) => y.map((s) => { const f = l.find((z) => z.urun_id === s.urun_id); return f ? { ...s, liste: Number(f.fiyat), elle: s.fiyat !== Number(f.fiyat) } : s }))
    })
  }, [urunlu, x.musteri_id])

  const adetYaz = (id: number, n: number) => { setHata(''); setSatirlar((l) => (n > 0 ? l.map((s) => (s.urun_id === id ? { ...s, adet: n } : s)) : l.filter((s) => s.urun_id !== id))) }
  const fiyatYaz = (id: number, n: number | null) => setSatirlar((l) => l.map((s) => (s.urun_id === id ? { ...s, fiyat: n ?? s.liste, elle: n != null && n !== s.liste, degisti: true } : s)))
  // Arama depo fişindeki gibidir: Enter ürünü ekler, miktara geçer; miktarda Enter yeniden aramaya döner. "Değiştir" denmişse o satırın yerine geçer
  const stoklar = useMemo(() => fiyatlar.map((f) => ({ ...f, id: f.urun_id, kod: (f as Fiyat & { kod?: string | null }).kod ?? null })), [fiyatlar])
  const arama = useRef<HTMLInputElement>(null), odak = useRef<string | null>(null)
  const [degisecek, setDegisecek] = useState<DSatir | null>(null)
  useEffect(() => { if (odak.current) { const k = odak.current; odak.current = null; document.querySelector<HTMLInputElement>(`.k-duzenle input[aria-label="${CSS.escape(k)} miktarı"]`)?.focus() } })
  const ekle = (f: (typeof stoklar)[number]) => {
    const yeni = (adet: number): DSatir => ({ urun_id: f.id, kod: f.kod, ad: f.ad, adet, fiyat: Number(f.fiyat), liste: Number(f.fiyat), elle: false, degisti: false })
    setHata(''); odak.current = f.ad
    if (degisecek && degisecek.urun_id !== f.id) {
      setSatirlar((l) => l.some((s) => s.urun_id === f.id) ? l.filter((s) => s.urun_id !== degisecek.urun_id).map((s) => (s.urun_id === f.id ? { ...s, adet: s.adet + degisecek.adet } : s)) : l.map((s) => (s.urun_id === degisecek.urun_id ? yeni(s.adet) : s)))
    } else setSatirlar((l) => (l.some((s) => s.urun_id === f.id) ? l : [...l, yeni(1)]))
    setDegisecek(null)
  }
  const yeniTutar = satirlar.reduce((t, s) => t + s.adet * s.fiyat, 0)
  const urunDegisti = urunlu && JSON.stringify(satirlar.map((s) => [s.urun_id, s.adet, s.fiyat])) !== ilk

  const kaydet = async () => {
    if (urunDegisti && !satirlar.length) return setHata('Siparişte en az bir ürün kalmalı. Siparişi kapatmak için listedeki İptal düğmesini kullanın.')
    setBekle(true); setHata('')
    if (yeniye && x.plasiyer_id && x.teslim_zamani) {
      const g = new Date(+new Date(x.teslim_zamani) + 3 * 3600e3).toISOString().slice(0, 10)
      const { data } = await sb.from('hesap_teslim').select('id').eq('plasiyer_id', x.plasiyer_id).eq('gun', g).limit(1)
      if (data?.length && !confirm(`${x.plasiyer?.ad ?? 'Plasiyer'} ${tarih(x.teslim_zamani)} hesabını vermiş. Bu siparişin ödemesi silinince o hesapta fark çıkar.\n\nYine de yeni siparişe çevrilsin mi?`)) { setBekle(false); return }
    }
    const { error } = await sb.rpc('siparis_duzenle', { p_id: x.id, p: {
      ...(yeniye ? { durum: 'yeni' } : {}),
      belge_tipi: belge, notlar: notu.trim(),
      ...(!bitti && plasiyer !== (x.plasiyer_id ?? '') ? { plasiyer_id: plasiyer || null } : {}),
      ...(!bitti && depo && (depo !== x.depo_id || plasiyer !== (x.plasiyer_id ?? '')) ? { depo_id: depo } : {}),
      ...(urunDegisti ? { satirlar: satirlar.map((s) => ({ urun_id: s.urun_id, adet: s.adet, ...(s.degisti ? { fiyat: s.fiyat } : {}) })) } : {}),
    } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else kaydedildi()
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere k-duzenle" role="dialog" aria-label="Sipariş düzenleme" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18 }}>Sipariş Düzenleme · fiş {x.fis_no}</h2>
        <b>{adSoyad(x.musteri ?? {})}</b>
        <div className="k-duzenle-ust">
          <label className="alan">Durum<select className="giris-kutu" disabled={x.durum !== 'teslim' || x.tip === 'ariza'} value={yeniye ? 'yeni' : x.durum} onChange={(e) => { setHata(''); setYeniye(e.target.value === 'yeni') }}>{(x.durum === 'teslim' ? ['teslim', 'yeni'] : [x.durum]).map((d) => <option key={d} value={d}>{DURUM[d] ?? d}</option>)}</select></label>
          <label className="alan">Plasiyer<select className="giris-kutu" disabled={bitti} value={plasiyer} onChange={(e) => plasiyerSec(Number(e.target.value) || '')}><option value="">Atanmamış</option>{secenek.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>
          <label className="alan">Depo<select className="giris-kutu" disabled={bitti} value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')}><option value="">—</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
          <label className="alan">Belge tipi<select className="giris-kutu" value={belge} onChange={(e) => setBelge(e.target.value)}>{Object.entries(BELGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        {yeniye && <div className="uyari turuncu">Kaydedince teslimde alınan ödeme (onaylanmış olsa da) silinir, ürünler depoya döner, sipariş yeniden bekleyenlere düşer{plasiyer ? ' ve plasiyere bildirim gider' : ''}.</div>}
        {!urunlu ? <>
          <Detay x={{ ...x, notlar: null }} />
          {x.durum === 'teslim' && x.tip !== 'ariza' && <div className="uyari turuncu">Teslim edilmiş siparişin ürünü ve plasiyeri değişmez, çünkü stoğu ve parası yazıldı. Yanlışlıkla teslim edildiyse ya da ürünü yanlışsa yeni siparişe çevirip burada düzeltin. <button type="button" className="dugme" style={{ display: 'block', marginTop: 8 }} onClick={() => { setHata(''); setYeniye(true) }}>Yeni siparişe çevir</button></div>}
        </> : <>
          {degisecek && <div className="uyari turuncu" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span><b>{degisecek.ad}</b> yerine gelecek ürünü seçin.</span><button className="dugme" style={{ marginLeft: 'auto' }} onClick={() => setDegisecek(null)}>Vazgeç</button></div>}
          <FisStokAra kutu={arama} urunler={stoklar} ekli={satirlar.map((s) => s.urun_id)} sec={ekle} yazi={(u, e) => `${e ? '✓ ' : ''}${tl(u.fiyat)}`} />
          <table className="k-tablo sol">
            <thead><tr><th>Stok Adı</th><th>Miktar</th><th>Birim Fiyat</th><th>Tutar</th><th /></tr></thead>
            <tbody>
              {satirlar.map((s) => <tr key={s.urun_id} className={degisecek?.urun_id === s.urun_id ? 'secili' : ''} onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('.adet-kutusu input')) { e.preventDefault(); arama.current?.focus() } }}>
                <td>{s.ad}</td><td><AdetKutusu ad={s.ad} adet={s.adet} yaz={(n) => adetYaz(s.urun_id, n)} /></td>
                <td><FiyatKutusu ad={s.ad} fiyat={s.fiyat} listeFiyati={s.liste} elle={s.elle} yaz={(n) => fiyatYaz(s.urun_id, n)} /></td>
                <td><b>{tl(s.adet * s.fiyat)}</b></td><td style={{ whiteSpace: 'nowrap' }}><button className="k-btn mavi" style={{ padding: '4px 10px', marginRight: 6 }} aria-label={`${s.ad} değiştir`} onClick={() => { setDegisecek(s); arama.current?.focus() }}>Değiştir</button><button className="k-btn kirmizi" style={{ padding: '4px 10px' }} aria-label={`${s.ad} sil`} onClick={() => adetYaz(s.urun_id, 0)}>Sil</button></td>
              </tr>)}
              {!satirlar.length && <tr><td colSpan={5} style={{ padding: 14, textAlign: 'center' }}>Ürün kalmadı. Stok Ara'dan ürün ekleyin.</td></tr>}
            </tbody>
          </table>
          <div className="k-duzenle-toplam"><span>{urunDegisti && yeniTutar !== tutar(x) ? `Eski tutar ${tl(tutar(x))}` : ''}</span><b>Toplam: {tl(yeniTutar)}</b></div>
        </>}
        <label className="alan">Not<textarea className="giris-kutu" rows={2} value={notu} onChange={(e) => setNotu(e.target.value)} /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  )
}
