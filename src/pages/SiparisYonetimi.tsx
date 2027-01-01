import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { pencereVar, useTuslar } from '../lib/tus'
import { useGunDonumu } from '../lib/gunDonumu'
import { adSoyad, hataMetni, saat, tarih, tl, buyuk } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import { EmanetBirak } from '../components/Emanet'
import { TahsilatEkle } from './TahsilatYonetimi'
import { BELGE, DURUM, SECIM, depoBul, fiyatDegisen, tutar, type Ham, type Plasiyer } from '../lib/siparisDuzen'
import SiparisDuzenle from '../components/SiparisDuzenle'
import './klasik.css'

type Kolon = { k: string; ad: string; sag?: boolean; deger: (x: Ham) => string; sira?: (x: Ham) => number }

const ODEME: Record<string, string> = { tahsil_edilecek: 'Tahsil Edilecek', tahsil_edildi: 'Tahsil Edildi', cari: 'Cari' }
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const kucuk = (s: string) => s.toLocaleLowerCase('tr-TR')
const sure = (x: Ham) => (x.durum === 'teslim' && x.teslim_zamani ? Math.max(0, Math.round((+new Date(x.teslim_zamani) - +new Date(x.olusturuldu)) / 60000)) : null)
const SAYFA = 1000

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

export default function SiparisYonetimi({ siparisAl }: { siparisAl: () => void }) {
  const [bas, setBas] = useState(bugun())
  const [bit, setBit] = useState(bugun())
  useGunDonumu([bas, bit], (g) => { setBas(g); setBit(g) })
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

  const getir = useCallback(async () => {
    const hepsi: Ham[] = []
    for (let i = 0; ; i += SAYFA) {
      let s = sb.from('siparis').select(SECIM).gte('olusturuldu', `${bas}T00:00:00+03:00`).lte('olusturuldu', `${bit}T23:59:59.999+03:00`)
      if (durum) s = s.eq('durum', durum)
      const { data, error } = await s.order('id', { ascending: false }).range(i, i + SAYFA - 1)
      if (error) throw error
      hepsi.push(...((data ?? []) as unknown as Ham[]))
      if ((data?.length ?? 0) < SAYFA) return hepsi
    }
  }, [bas, bit, durum])
  const [surum, setSurum] = useState(0)
  const uyariRef = useRef('') // yenilemeden sonra da ekranda kalacak uyarı
  const yenile = (uyari = '') => { uyariRef.current = uyari; setSurum((x) => x + 1) }
  // Süzgeç değişince eski sorgunun geç gelen cevabı yenisinin üstüne yazmasın
  useEffect(() => {
    let iptal = false
    getir().then((l) => { if (!iptal) { setListe(l); setHata(uyariRef.current); uyariRef.current = '' } }, (e) => { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)) } })
    return () => { iptal = true }
  }, [getir, surum])
  useEffect(() => { setSecili(new Set()); setAcik(null); setListe(null) }, [bas, bit, durum])
  // Liste kendiliğinden yenilenmez (istenen bu): yalnız Yenile'ye basınca, süzgeç değişince ve bu sayfadaki bir işlemden sonra alınır.
  // Ekrandaki satır eski olabileceği için düzenleme ve tahsilat açılırken siparişin son hâli yeniden okunur.
  const duzenleAc = async (x: Ham) => {
    const { data, error } = await sb.from('siparis').select(SECIM).eq('id', x.id).maybeSingle()
    if (error || !data) { if (error) hataKaydet(error); setHata(error ? hataMetni(error) : 'Sipariş bulunamadı.'); return }
    setHata(''); setDuzenle(data as unknown as Ham)
  }
  const tahsilAc = async (x: Ham) => {
    setMesaj('')
    const { data, error } = await sb.rpc('cari_siparis_durumu', { p_siparisler: [x.id] })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    const y = (data as { tutar: number; kalan: number }[] | null)?.[0]
    if (!y) { yenile('Bu siparişin durumu değişmiş, liste yenilendi.'); return }
    const c = { tutar: Number(y.tutar), kalan: Number(y.kalan) }
    setHata(''); setCari((o) => ({ ...o, [x.id]: c }))
    if (odendi(c)) setMesaj('Bu sipariş bu arada ödenmiş.'); else setTahsil(x)
  }

  const kolonlar = useMemo<Kolon[]>(() => [
    { k: 'fis', ad: 'FİŞ NO', deger: (x) => String(x.fis_no), sira: (x) => x.fis_no },
    { k: 'tarih', ad: 'TARİH', deger: (x) => `${tarih(x.olusturuldu)} ${saat(x.olusturuldu)}`, sira: (x) => +new Date(x.olusturuldu) },
    { k: 'durum', ad: 'DURUM', deger: (x) => `${DURUM[x.durum] ?? x.durum}${fiyatDegisen(x).length ? ' · Fiyatı Değişti' : ''}` },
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
    setGezilen(o.x.id); setSecili(new Set([o.x.id])); setAcik(o.x.id); void duzenleAc(o.x)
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
    if (!confirm(`${ad} iptal edilsin mi?${teslim ? `\n\nDikkat: ${teslim} tanesi teslim edilmiş. Ürünler depoya döner, teslimde alınan ödeme (onaylanmış olsa da) silinir.` : ''}${l.some((x) => x.arniva.some((a) => a.durum === 'gitti')) ? '\n\nArniva’ya gönderilmiş sipariş var. Oradaki kayıt kendiliğinden silinmez, Arniva’da da iptal edin.' : ''}`)) return
    // Yalnız ekranda görülen durumda duranlar iptal edilir: "Yeni" görünen sipariş bu arada teslim edildiyse dokunulmaz
    setBekle(true); setHata('')
    let olan = 0, e: unknown = null
    for (const d of new Set(l.map((x) => x.durum))) {
      const { data, error } = await sb.from('siparis').update({ durum: 'iptal' }).in('id', l.filter((x) => x.durum === d).map((x) => x.id)).eq('durum', d).select('id')
      if (error) { e = error; break }
      olan += data?.length ?? 0
    }
    setBekle(false); setSecili(new Set())
    if (e) hataKaydet(e)
    const uyari = e ? hataMetni(e) : olan < l.length ? `${l.length - olan} sipariş bu arada teslim ya da iptal edilmiş, dokunulmadı. Liste yenilendi, yeniden bakın.` : ''
    yenile(uyari)
  }
  // Seçili siparişler başka plasiyere verilir. Teslim ya da iptal olanlar değişmez; depo eski plasiyerinkiyse yenisininkine geçer, elle seçilmişse kalır
  const plasiyerVer = async (p: number) => {
    const ad = plasiyerler.find((y) => y.id === p)?.ad ?? '', acik = secilenler.filter((x) => x.durum === 'yeni'), l = acik.filter((x) => x.plasiyer_id !== p), kapali = secilenler.length - acik.length
    if (!l.length) return setHata(acik.length ? `Seçili siparişler zaten ${ad} üzerinde.` : 'Teslim edilmiş ya da iptal siparişin plasiyeri değişmez.')
    if (!Number.isFinite(depoBul(plasiyerler, p))) return setHata(`${ad} adlı plasiyerin deposu yok, sipariş verilemez. Başka plasiyer seçin.`)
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
    setBekle(false)
    if (e) hataKaydet(e)
    const uyari = e ? `${hataMetni(e)}${degisen ? ` ${degisen} sipariş değişti, kalanlar değişmedi.` : ''}` : degisen < l.length ? `${l.length - degisen} sipariş o arada teslim ya da iptal edildiği için değişmedi.` : ''
    if (!uyari) setSecili(new Set())
    yenile(uyari)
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
        <button className="k-btn mavi" disabled={secilenler.length !== 1} onClick={() => void duzenleAc(secilenler[0])}>Düzenle</button>
        <button className="k-btn kirmizi" disabled={bekle || !secilenler.some((x) => x.durum !== 'iptal')} onClick={iptalEt}>İptal</button>
        <button className="k-btn beyaz" disabled={secilenler.length !== 1 || secilenler[0].durum !== 'teslim' || secilenler[0].tip === 'ariza'} onClick={() => setBirak(secilenler[0])}>Emanet Kaldı</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={excel}>Excel</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => print()}>Yazdır</button>
        <select className="k-btn mavi k-secmeli" title="Önce listeden siparişleri seçin" aria-label="Seçili siparişlerin plasiyerini değiştir" disabled={bekle || !secilenler.some((x) => x.durum === 'yeni')} value="" onChange={(e) => e.target.value && plasiyerVer(Number(e.target.value))}>
          <option value="">Plasiyer Değiştir ▾</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}
        </select>
        <select className="k-kutu" aria-label="Belge türünü değiştir" disabled={bekle || !secilenler.length} value="" onChange={(e) => e.target.value && guncelle(secilenler.map((x) => x.id), { belge_tipi: e.target.value })}>
          <option value="">Belge Türü…</option>{Object.entries(BELGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="date" className="k-kutu" value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç tarihi" />
        <input type="date" className="k-kutu" value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş tarihi" />
        <select className="k-kutu" value={durum} onChange={(e) => setDurum(e.target.value)} aria-label="Sipariş durumu">
          <option value="">Bütün Durumlar</option>{Object.entries(DURUM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="k-btn mavi" onClick={() => yenile()}>Yenile</button>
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
                  {kolonlar.map((c) => <td key={c.k} className={`s-${c.k}`} style={c.sag ? { textAlign: 'right' } : undefined}>{c.k === 'durum' && fiyatDegisen(x).length ? <>{DURUM[x.durum]} <span className="k-fiyat-et">Fiyatı Değişti</span></> : c.k !== 'cari' || !cari[x.id] ? c.deger(x) : odendi(cari[x.id]) ? <span className="k-cari odendi">{c.deger(x)}</span>
                    : <button type="button" className="k-cari" title="Tahsilat girmek için tıklayın" onClick={(e) => { e.stopPropagation(); sonTik.current = null; void tahsilAc(x) }}>{c.deger(x)}</button>}</td>)}
                </tr>
                {acik === x.id && <SatirDetay x={x} kolonlar={kolonlar} kisiler={kisiler} />}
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
      {duzenle && <SiparisDuzenle x={duzenle} plasiyerler={plasiyerler} kapat={() => setDuzenle(null)} kaydedildi={(m) => { setDuzenle(null); setHata(''); setMesaj(m ?? ''); yenile() }} />}
    </main>
  )
}

// Listede açılan içerik: ana tablonun kendi sütunlarına yazılır ki tutarlar TUTAR sütununun altına gelsin
function SatirDetay({ x, kolonlar, kisiler }: { x: Ham; kolonlar: Kolon[]; kisiler: Record<string, string> }) {
  const m = kolonlar.findIndex((c) => c.k === 'musteri'), kalan = kolonlar.length - m - 2
  const satir = (k: string | number, ad: ReactNode, birim: ReactNode, t: number) => <tr key={k} className="k-detay k-kalem"><td className="k-isaret" /><td colSpan={m}>{ad}</td><td className="kd-birim">{birim}</td><td className="kd-tutar">{tl(t)}</td><td colSpan={kalan} /></tr>
  const yazi = (k: string, ic: ReactNode) => <tr key={k} className="k-detay k-kalem"><td className="k-isaret" /><td colSpan={kolonlar.length}>{ic}</td></tr>
  return <>
    {x.satirlar.map((s) => satir(s.id, <><b className="kd-adet">{Number(s.adet).toLocaleString('tr-TR')} ×</b><b>{s.urun?.ad}</b></>, Number(s.adet) !== 1 && `tanesi ${tl(s.birim_fiyat)}`, Number(s.adet) * Number(s.birim_fiyat)))}
    {x.satirlar.length > 1 && satir('toplam', <><span className="kd-adet" /><b>Toplam</b></>, null, tutar(x))}
    {fiyatDegisen(x).map((d) => yazi(`fiyat-${d.satir.id}`, <span className="kd-fiyat"><b>Fiyatı değişti:</b> {d.satir.urun?.ad} · {tl(d.eski)} → <b>{tl(d.yeni)}</b> <small>{[kisiler[d.son.kisi ?? ''], `${tarih(d.son.zaman)} ${saat(d.son.zaman)}`].filter(Boolean).join(' · ')}</small></span>))}
    {x.satis_grubu && yazi('grup', `Mağaza satışı: ${x.satis_grubu.ad}`)}
    {x.notlar && yazi('not', <span className="kd-not"><b>Not:</b> {x.notlar}</span>)}
    {!x.satirlar.length && !x.notlar && yazi('bos', 'Siparişte ürün yok.')}
  </>
}
