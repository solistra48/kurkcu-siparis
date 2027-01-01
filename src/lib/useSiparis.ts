import { istekBitti, istekNo } from './istek'
import { adetDuzelt } from './kusurat'
import { ileriYenile } from './ileriListe'
import { molada, useMolalar } from './mola'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from './supabase'
import { saat, aramaMetni, telefonYaz, hataMetni } from './format'

export type Sonuc = { id: number; mava_kodu: string | null; ad: string | null; soyad: string | null; grup: string | null; cari_verilir: boolean; telefon: string | null; adres: string | null; semt: string | null }
export type Adres = { id: number; tip: string | null; metin: string | null; tarif: string | null; apartman: string | null; dis_kapi: string | null; ic_kapi: string | null; varsayilan: boolean; enlem: number | null; boylam: number | null; konum_arama: string | null; konum_kaynak: string | null; konum_tarihi: string | null; konum_eden: string | null; semt: { id: number; ad: string; plasiyer_id: number | null } | null; mahalle: { id: number; ad: string } | null; sokak: { id: number; ad: string } | null }
export type Semt = { id: number; ad: string; plasiyer_id: number | null; aktif?: boolean }
// Pasif semt (ör. Aksaz) listelerde çıkmaz; yalnız adresi zaten orada olan müşteride görünür
export const acikSemt = <T extends { id: number; aktif?: boolean }>(l: T[], secili?: number | string | null) => l.filter((x) => x.aktif !== false || String(x.id) === String(secili ?? ''))
export type Yer = { semt: number | null; mahalle: number | null; sokak: number | null }
export type Musteri = { id: number; aktif: boolean; mava_kodu: string | null; ad: string | null; soyad: string | null; unvan: string | null; cari_verilir: boolean; fatura_ister: boolean; bakiye_goster: boolean; notlar: string | null; grup_id: number | null; grup: { ad: string } | null; adresler: Adres[]; telefonlar: { numara: string; ana: boolean }[] }
export type Fiyat = { urun_id: number; ad: string; grup: string | null; grup_sira: number; fiyat: number; normal_fiyat: number; kaynak: 'ozel' | 'grup' | 'normal' }
export type Plasiyer = { id: number; ad: string; depo: { id: number; ad: string }[] }
export type Depo = { id: number; ad: string }
export type GecmisSiparis = { id: number; adres_id?: number | null; tip?: string; fis_no: number; durum: string; olusturuldu: string; satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[] }
// Müşterinin son siparişlerinde en sık aldığı ürünler; fiyat, en son aldığı siparişteki birim fiyattır
export type SonUrun = { urun_id: number; kez: number; fiyat: number; tarih: string; adet: number }
type SonHam = { olusturuldu: string; satirlar: { urun_id: number; adet: number; birim_fiyat: number }[] }
const SON_SIPARIS = 30
const sonUrunleriBul = (l: SonHam[]) => {
  const m = new Map<number, SonUrun>()
  for (const s of l) { // yeniden eskiye
    const buSiparis = new Set<number>()
    for (const x of s.satirlar) {
      if (Number(x.adet) <= 0 || Number(x.birim_fiyat) < 0) continue // depozito iadesi alış değildir
      const o = m.get(x.urun_id)
      if (!o) m.set(x.urun_id, { urun_id: x.urun_id, kez: 1, fiyat: Number(x.birim_fiyat), tarih: s.olusturuldu, adet: Number(x.adet) })
      else if (!buSiparis.has(x.urun_id)) o.kez++
      buSiparis.add(x.urun_id)
    }
  }
  return [...m.values()].sort((a, b) => b.kez - a.kez || b.tarih.localeCompare(a.tarih))
}
// Plasiyer telefonuna gelen müşteri kartı; bekleyen: müşterinin başka plasiyerdeki teslim edilmemiş siparişleri
type Kart = { musteri: Musteri; fiyatlar: Fiyat[]; bakiye_gorur: boolean; bekleyen: { fis_no: number; olusturuldu: string; plasiyer: string | null }[] }
// Para sipariş alınırken değil teslimde ya da Tahsilat'ta kasaya yazılır; "tahsil edildi" burada seçilemez
export type OdemeDurumu = 'tahsil_edilecek' | 'cari'
export type Belge = 'belgesiz' | 'yazarkasa' | 'irsaliye' | 'fatura'
export type Yontem = '' | 'nakit' | 'kart' | 'havale' | 'avans'

export const urunKisa = (ad: string) => ad.replace(/^BOZDOĞAN MADRAN /, '').replace(/ LPG/, '').toLocaleLowerCase('tr-TR').replace(/(^|\s)\S/g, (h) => h.toLocaleUpperCase('tr-TR'))

// Sipariş Al ekranının bütün işi burada; "Yeni" ve "Klasik" görünüm aynı mantığı kullanır
// Yarım kalan siparişin saklanan hâli (müşteri adı ve fiyat saklanmaz, açılınca yeniden alınır)
export type Taslak = {
  musteri: number | null; adres: number | null; yer: Yer | null; sepet: Record<number, number>; elPlasiyer: { yer: string; id: number | null } | null; elDepo?: { yer: string; id: number } | null
  grup?: number | null; odeme: OdemeDurumu; yontem: Yontem; pos: number | null; belge: Belge; ileri: string; ileriElle?: boolean; dna: string; notlar: string; arama: string; gelen: string | null; arayan?: string | null; elFiyat?: Record<number, number>; adresYazi?: AdresYazi | null; adresSor?: boolean
}
// Müşteri üzerinden yazılarak düzeltilen adres alanları
export type AdresYazi = Partial<Record<'metin' | 'tarif' | 'apartman' | 'dis_kapi' | 'ic_kapi', string>>
// Kutu içinde (web): no = arayan numara, taslak = saklanan sipariş, gonderildi = sipariş kaydedilince kutu kapanır. Telefon ekranı ikisini de vermez.
// sinirli: plasiyer telefonu; müşteri tabloları ona kapalıdır, seçtiği müşterinin kartı siparis_musteri ile gelir
export function useSiparis({ no: kutuNo, taslak, gonderildi, sinirli = false }: { no?: string; taslak?: Taslak; gonderildi?: (mesaj: string) => void; sinirli?: boolean } = {}) {
  const [arama, setArama] = useState(taslak?.arama ?? kutuNo ?? '')
  const [sonuclar, setSonuclar] = useState<Sonuc[]>([])
  const [araniyor, setAraniyor] = useState(false)
  const [gelenArama, setGelenArama] = useState<string | null>(taslak ? taslak.gelen : kutuNo ?? null)
  // Dükkanı arayan numara: müşteri elle aransa da kutu boyunca durur, siparişle plasiyere gider
  const [arayan, setArayan] = useState<string | null>(taslak ? taslak.arayan ?? taslak.gelen : kutuNo ?? null)
  const [bekleyenMusteri, setBekleyenMusteri] = useState(taslak?.musteri ?? null) // saklanan müşteri daha yüklenmedi
  const [musteri, setMusteri] = useState<Musteri | null>(null)
  const [adresId, setAdresId] = useState<number | null>(taslak?.adres ?? null)
  const [adresSor, setAdresSor] = useState(taslak?.adresSor ?? false) // birden çok adres var, hangisi olduğu daha seçilmedi
  const [kayitliFiyatlar, setFiyatlar] = useState<Fiyat[]>([]) // müşterinin kendi fiyatları
  const [geciciGrup, setGeciciGrup] = useState<number | null>(taslak?.grup ?? null) // yalnız bu siparişin fiyat grubu; müşterinin kaydı değişmez
  const [grupFiyat, setGrupFiyat] = useState<{ grup: number; m: Record<number, number> } | null>(null)
  const grupHazir = !geciciGrup || grupFiyat?.grup === geciciGrup
  const fiyatlar = useMemo(() => (!geciciGrup || grupFiyat?.grup !== geciciGrup ? kayitliFiyatlar : kayitliFiyatlar.map((f): Fiyat => {
    if (f.kaynak === 'ozel') return f // müşterinin özel fiyatı her grupta geçerlidir
    const g = grupFiyat.m[f.urun_id]
    return g != null ? { ...f, fiyat: Number(f.normal_fiyat) < 0 ? -g : g, kaynak: 'grup' } : { ...f, fiyat: Number(f.normal_fiyat), kaynak: 'normal' }
  })), [kayitliFiyatlar, geciciGrup, grupFiyat])
  const [gecmis, setGecmis] = useState<GecmisSiparis[]>([])
  const [sonUrunler, setSonUrunler] = useState<SonUrun[]>([])
  const [bakiye, setBakiye] = useState<number | null>(null)
  const [baskaBekleyen, setBaskaBekleyen] = useState<Kart['bekleyen']>([])
  const [sekme, setSekme] = useState<string>('')
  const [sepet, setSepet] = useState<Record<number, number>>(taslak?.sepet ?? {})
  const [elFiyat, setElFiyat] = useState<Record<number, number>>(taslak?.elFiyat ?? {}) // bu siparişe özel birim fiyat
  const [plasiyerler, setPlasiyerler] = useState<Plasiyer[]>([])
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  const [plasiyerId, setPlasiyerId] = useState<number | null>(null)
  const [elPlasiyer, setElPlasiyer] = useState(taslak?.elPlasiyer ?? null) // elle seçilen plasiyer, seçildiği müşteri/adres/semt için geçerli
  const [odeme, setOdeme] = useState<OdemeDurumu>(taslak?.odeme === 'cari' ? 'cari' : 'tahsil_edilecek')
  const [yontem, setYontem] = useState<Yontem>(taslak?.yontem ?? '')
  const [posId, setPosId] = useState<number | null>(taslak?.pos ?? null)
  const [belge, setBelge] = useState<Belge>(taslak?.belge ?? 'belgesiz')
  const [ileri, setIleri] = useState(taslak?.ileri ?? '')
  const [depolar, setDepolar] = useState<Depo[]>([])
  const [elDepo, setElDepo] = useState(taslak?.elDepo ?? null)
  const { liste: molalar } = useMolalar()
  const molaBitisi = (id: number | null) => { const m = molalar?.find((x) => x.plasiyer_id === id); return molada(m) ? saat(m!.bitis) : '' }
  const [ileriElle, setIleriElle] = useState(!!taslak?.ileriElle) // saati gelince kendiliğinden gitmez, pencere açılır
  const [dna, setDna] = useState(taslak?.dna ?? '')
  const [notlar, setNotlar] = useState(taslak?.notlar ?? '')
  const [semtler, setSemtler] = useState<Semt[]>([])
  const [yeniYer, setYeniYer] = useState<Yer | null>(taslak?.yer ?? null) // siparişte değiştirilen semt/mahalle/sokak; sipariş kaydedilince adrese yazılır
  const [kayit, setKayit] = useState<{ durum: 'bos' | 'kaydediliyor' | 'tamam' | 'hata'; mesaj?: string }>({ durum: 'bos' })
  const aramaRef = useRef<HTMLInputElement>(null)
  const [aramaSonu, setAramaSonu] = useState<{ q: string; hata: boolean } | null>(null) // hangi yazı için arama bitti
  const [adresYazi, setAdresYazi] = useState<AdresYazi | null>(taslak?.adresYazi ?? null) // daha kaydedilmemiş adres düzeltmesi
  const [adresBekle, setAdresBekle] = useState(false)
  const fatura = useRef<{ id: number; ister: boolean } | null>(null)
  const aramaSirasi = useRef(0), sonAranan = useRef('')

  useEffect(() => {
    sb.from('plasiyer').select('id, ad, depo:kendi_depo(id, ad)').eq('aktif', true).neq('tur', 'tahsilatci').order('id')
      .then(({ data, error }) => { if (error) hataKaydet(error); else setPlasiyerler(data as unknown as Plasiyer[]) })
    sb.from('depo').select('id, ad, tur').in('tur', ['plasiyer', 'ana']).eq('aktif', true).order('ad').then(({ data, error }) => { if (error) hataKaydet(error); else setDepolar((data ?? []) as Depo[]) })
    sb.from('semt').select('id, ad, plasiyer_id, aktif').order('ad').then(({ data, error }) => { if (error) hataKaydet(error); else setSemtler(data as Semt[]) })
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
  }, [])

  useEffect(() => {
    if (!geciciGrup) return
    let iptal = false
    sb.from('grup_fiyat').select('urun_id, fiyat').eq('grup_id', geciciGrup).then(({ data, error }) => {
      if (iptal) return
      if (error) { hataKaydet(error); setGeciciGrup(null); setKayit({ durum: 'hata', mesaj: `Grup fiyatları alınamadı: ${hataMetni(error)}` }); return }
      setGrupFiyat({ grup: geciciGrup, m: Object.fromEntries((data ?? []).map((x) => [x.urun_id, Number(x.fiyat)])) })
    })
    return () => { iptal = true }
  }, [geciciGrup])

  const musteriAc = useCallback(async (id: number, sepetiKoru = false) => {
    aramaSirasi.current++; setAraniyor(false); setSonuclar([])
    if (!sepetiKoru) { setBekleyenMusteri(null); setElPlasiyer(null); setYeniYer(null); setAdresYazi(null); setKayit({ durum: 'bos' }); setSepet({}); setElFiyat({}); setGeciciGrup(null); setNotlar(''); setDna(''); setIleri(''); setOdeme('tahsil_edilecek'); setYontem(''); setPosId(null) }
    const kart = sinirli ? sb.rpc('siparis_musteri', { p_musteri: id }).then((r) => ({ error: r.error ?? (r.data ? null : { message: 'Müşteri bulunamadı' }), data: r.data as Kart | null })) : null
    const [m, f, g, b, su] = await Promise.all([
      kart ? kart.then((k) => ({ error: k.error, data: k.data?.musteri })) :
      sb.from('musteri').select('id, aktif, mava_kodu, ad, soyad, unvan, cari_verilir, fatura_ister, bakiye_goster, notlar, grup_id, grup:musteri_grubu(ad), adresler:adres(id, tip, metin, tarif, apartman, dis_kapi, ic_kapi, varsayilan, enlem, boylam, konum_arama, konum_kaynak, konum_tarihi, konum_eden, semt(id, ad, plasiyer_id), mahalle(id, ad), sokak(id, ad)), telefonlar:musteri_telefon(numara, ana)').eq('id', id).single(),
      kart ? kart.then((k) => ({ error: k.error, data: k.data?.fiyatlar })) : sb.rpc('musteri_fiyatlari', { p_musteri: id }),
      sb.from('siparis').select('id, fis_no, durum, olusturuldu, adres_id, tip, satirlar:siparis_satir(adet, birim_fiyat, urun(ad))').eq('musteri_id', id).neq('durum', 'iptal').order('olusturuldu', { ascending: false }).limit(4),
      sb.rpc('musteri_bakiye', { p_musteri: id }),
      sb.from('siparis').select('olusturuldu, satirlar:siparis_satir(urun_id, adet, birim_fiyat)').eq('musteri_id', id).neq('durum', 'iptal').neq('tip', 'ariza').order('olusturuldu', { ascending: false }).limit(SON_SIPARIS),
    ])
    if (m.error) { hataKaydet(m.error); setKayit({ durum: 'hata', mesaj: hataMetni(m.error) }); return }
    const mm = m.data as unknown as Musteri
    mm.adresler.sort((a, b) => Number(b.varsayilan) - Number(a.varsayilan))
    setMusteri(mm); setBekleyenMusteri(null)
    // Fatura isteyen müşterinin siparişi Avans gelir; kart açıkken "Fatura ister" değişirse ödeme de değişir
    const onceki = fatura.current
    fatura.current = { id, ister: mm.fatura_ister }
    if (!sepetiKoru) setYontem(mm.fatura_ister ? 'avans' : '')
    else if (onceki?.id === id && onceki.ister !== mm.fatura_ister) setYontem((y) => (mm.fatura_ister ? 'avans' : y === 'avans' ? '' : y))
    if (!sepetiKoru) setAdresSor(mm.adresler.length > 1)
    setFiyatlar((f.data ?? []) as Fiyat[])
    setGecmis((g.data ?? []) as unknown as GecmisSiparis[])
    if (su.error) hataKaydet(su.error)
    setSonUrunler(sonUrunleriBul((su.data ?? []) as SonHam[]))
    const k = kart ? (await kart).data : null
    setBaskaBekleyen(k?.bekleyen ?? [])
    setBakiye(b.error || (k && !k.bakiye_gorur) ? null : Number(b.data)) // göremediği siparişler varsa bakiye yanlış çıkar, hiç gösterilmez
    setAdresId((onceki) => mm.adresler.some((a) => a.id === onceki) ? onceki : mm.adresler[0]?.id ?? null)
    setSekme((onceki) => sepetiKoru && onceki ? onceki : ((f.data ?? []) as Fiyat[])[0]?.grup ?? '')
  }, [sinirli])

  const ara = useCallback(async (q: string, otomatikAc = false) => {
    const sira = ++aramaSirasi.current
    sonAranan.current = q
    if (q.trim().length < 2) { setAraniyor(false); setSonuclar([]); return }
    setAraniyor(true)
    const { data, error } = await sb.rpc('musteri_ara', { q: aramaMetni(q) })
    if (sira !== aramaSirasi.current) return // bu arada başka arama yapıldı ya da müşteri açıldı
    setAraniyor(false)
    setAramaSonu({ q, hata: !!error })
    if (error) { hataKaydet(error); setSonuclar([]); return }
    const s = (data ?? []) as Sonuc[]
    if (otomatikAc && s.length === 1) musteriAc(s[0].id)
    else setSonuclar(s)
  }, [musteriAc])

  // Telefonla gelen kutu: arayan müşteri kendiliğinden açılır
  useEffect(() => {
    if (kutuNo && !taslak) ara(kutuNo, true)
  }, [kutuNo, taslak, ara])
  // Saklanan kutu: müşteri, fiyat ve bakiye güncel hâliyle yeniden alınır, girilenler korunur
  useEffect(() => { if (taslak?.musteri) musteriAc(taslak.musteri, true); else if (taslak?.gelen) ara(taslak.gelen) }, [taslak, musteriAc, ara])

  useEffect(() => {
    if ((gelenArama && arama === gelenArama) || (taslak?.musteri && arama === taslak.arama)) return
    const t = setTimeout(() => { if (sonAranan.current !== arama) ara(arama) }, 300)
    return () => clearTimeout(t)
  }, [arama, ara, gelenArama, taslak])

  const adres = musteri?.adresler.find((a) => a.id === adresId) ?? null
  const yer: Yer = yeniYer ?? { semt: adres?.semt?.id ?? null, mahalle: adres?.mahalle?.id ?? null, sokak: adres?.sokak?.id ?? null }
  const semtPlasiyeri = yeniYer ? semtler.find((x) => x.id === yer.semt)?.plasiyer_id : adres?.semt?.plasiyer_id
  // Semt değişince plasiyer (ve onun deposu) kendiliğinden değişir; sonradan elle seçilen plasiyer korunur
  const yerAnahtari = `${musteri?.id ?? ''}/${adresId ?? ''}/${yer.semt ?? ''}`
  useEffect(() => {
    if (elPlasiyer?.yer === yerAnahtari) { setPlasiyerId(elPlasiyer.id); return }
    // Semtte "Boş" seçiliyse boş gelir, siparişi alan seçer; semti yazılmamış adres Dükkan Hesabı'na gider
    const p = yer.semt && semtPlasiyeri === null ? null : plasiyerler.find((x) => x.id === semtPlasiyeri) ?? plasiyerler.find((x) => x.ad === 'Dükkan Hesabı')
    setPlasiyerId(p?.id ?? null)
  }, [yerAnahtari, elPlasiyer, semtPlasiyeri, plasiyerler, yer.semt])

  const plasiyerElle = (id: number | null) => { setElPlasiyer({ yer: yerAnahtari, id }); setPlasiyerId(id) }
  // Listede semte bakan plasiyer ve onunla aynı depoyu kullananlar çıkar (Merkez: Dükkan Hesabı, Alper); "Diğer plasiyerler…" hepsini açar
  const [hepsiYer, setHepsiYer] = useState<string | null>(null)
  const semtinki = plasiyerler.find((x) => x.id === semtPlasiyeri), semtDepo = semtinki?.depo?.[0]?.id
  const daralt = !!semtinki && hepsiYer !== yerAnahtari
  const secilecekler = daralt ? plasiyerler.filter((x) => x.id === semtinki.id || x.id === plasiyerId || (semtDepo != null && x.depo?.[0]?.id === semtDepo)) : plasiyerler
  const digerVar = secilecekler.length < plasiyerler.length
  const plasiyerSec = (v: string) => (v === 'diger' ? setHepsiYer(yerAnahtari) : plasiyerElle(Number(v) || null))

  // Depo kendiliğinden plasiyerinkidir; elle seçilirse (örn. Merkez) plasiyer değişse de bu müşteri için kalır
  const kendiDepo = [...(plasiyerler.find((x) => x.id === plasiyerId)?.depo ?? [])].sort((a, b) => a.id - b.id)[0]?.id ?? null
  const depoId = elDepo?.yer === yerAnahtari ? elDepo.id : kendiDepo
  // Deposu olmayan plasiyerle satış yapılmaz; sunucu da reddeder (siparis_depo_sart)
  const deposuzAd = depoId == null ? plasiyerler.find((x) => x.id === plasiyerId)?.ad : undefined
  const deposuz = deposuzAd ? `${deposuzAd} adlı plasiyerin deposu yok, satış yapılamaz. Başka plasiyer ya da bir depo seçin.` : ''
  const gruplar = useMemo(() => [...new Set(fiyatlar.map((f) => f.grup ?? 'Diğer'))], [fiyatlar])
  const fiyatMap = useMemo(() => Object.fromEntries(fiyatlar.map((f) => [f.urun_id, f])), [fiyatlar])
  const satirlar = Object.entries(sepet).filter(([id]) => fiyatMap[Number(id)]).map(([id, adet]) => {
    const f = fiyatMap[Number(id)], el = elFiyat[Number(id)]
    const kendi = kayitliFiyatlar.find((x) => x.urun_id === Number(id))
    // yaz: fiyat müşterinin kendi fiyatından farklı (elle ya da geçici grupla), siparişe açıkça yazılır
    return { f: { ...f, fiyat: el ?? Number(f.fiyat) }, adet, listeFiyati: Number(f.fiyat), elle: el != null, yaz: el != null || Number(kendi?.fiyat) !== Number(f.fiyat) }
  })
  const toplam = satirlar.reduce((s, x) => s + Number(x.f.fiyat) * x.adet, 0)
  const bekleyen = gecmis.filter((g) => g.durum === 'yeni')
  // Miktar tam sayıdır, yalnız hortumda küsurat olur; sıfıra inen ürün sepetten (elle yazılan fiyatıyla birlikte) çıkar
  const adetYaz = (id: number, n: number) => {
    const adet = adetDuzelt(n, fiyatMap[id]?.ad)
    setSepet((s) => { const c = { ...s }; if (!(adet > 0)) delete c[id]; else c[id] = adet; return c })
    if (!(adet > 0)) fiyatYaz(id, null)
  }
  const ekle = (id: number, d = 1) => adetYaz(id, (sepet[id] ?? 0) + d)
  const fiyatYaz = (id: number, n: number | null) => setElFiyat((s) => { const c = { ...s }; if (n == null) delete c[id]; else c[id] = n; return c })

  const tekrarla = (g: GecmisSiparis) => {
    const yeni: Record<number, number> = {}
    for (const s of g.satirlar) {
      const f = fiyatlar.find((x) => x.ad === s.urun?.ad)
      if (f) yeni[f.urun_id] = (yeni[f.urun_id] ?? 0) + Number(s.adet)
    }
    setSepet(yeni)
  }

  const sifirla = () => {
    setArayan(null); setMusteri(null); setBekleyenMusteri(null); setElPlasiyer(null); setElDepo(null); setAdresId(null); setAdresSor(false); setYeniYer(null); setAdresYazi(null); setBakiye(null); setFiyatlar([]); setGecmis([]); setSonUrunler([]); setSekme(''); setSepet({}); setElFiyat({}); setGeciciGrup(null)
    setOdeme('tahsil_edilecek'); setYontem(''); setPosId(null); setBelge('belgesiz'); setIleri(''); setIleriElle(false); setDna(''); setNotlar('')
    setArama(''); setGelenArama(null); setSonuclar([]); setKayit({ durum: 'bos' })
    history.replaceState(null, '', location.pathname + location.hash)
    aramaRef.current?.focus()
  }

  // Ekranda değiştirilen adres yazısını ve semt/mahalle/sokağı müşterinin adresine yazar; adresi yoksa yeni adres açar
  const adresiYaz = async (): Promise<{ id: number | null; hata?: string }> => {
    if (!musteri || (!yeniYer && !adresYazi)) return { id: adresId }
    const alan = { ...(yeniYer ? { semt_id: yeniYer.semt, mahalle_id: yeniYer.mahalle, sokak_id: yeniYer.sokak } : {}),
      ...Object.fromEntries(Object.entries(adresYazi ?? {}).map(([k, v]) => [k, v.trim() || null])) }
    const a = adresId ? await sb.from('adres').update(alan).eq('id', adresId).select('id').single() : await sb.from('adres').insert({ ...alan, musteri_id: musteri.id, varsayilan: true }).select('id').single()
    if (a.error) { hataKaydet(a.error); return { id: adresId, hata: `Adres kaydedilemedi: ${hataMetni(a.error)}` } }
    return { id: a.data.id }
  }

  // Tarih ve gönderme şekli dışarıdan gelir: İleri Tarihli penceresi seçtiği saatle doğrudan kaydeder. Kaydolduysa true döner.
  const kaydetAsil = async (ileri: string, ileriElle: boolean): Promise<boolean> => {
    if (!musteri || satirlar.length === 0 || kayit.durum === 'kaydediliyor') return false
    if (ileri && !(new Date(ileri).getTime() > Date.now())) { setKayit({ durum: 'hata', mesaj: 'İleri tarih geçmişte kalmış. Yeni bir tarih seçin ya da kaldırın.' }); return false }
    if (deposuz) { setKayit({ durum: 'hata', mesaj: deposuz }); return false }
    if (!grupHazir) { setKayit({ durum: 'hata', mesaj: 'Seçtiğiniz grubun fiyatları yükleniyor, birkaç saniye sonra yeniden deneyin.' }); return false }
    setKayit({ durum: 'kaydediliyor' })
    const a = await adresiYaz()
    if (a.hata) { setKayit({ durum: 'hata', mesaj: a.hata }); return false }
    const siparisAdresi = a.id
    // Sipariş kaydı hata verip tekrar denenirse ikinci adres açılmasın
    if (!adresId && a.id) setAdresId(a.id)
    const govde = {
      musteri_id: musteri.id, adres_id: siparisAdresi, plasiyer_id: plasiyerId, depo_id: depoId !== kendiDepo ? depoId : null, odeme_durumu: odeme, odeme_yontemi: yontem, pos_id: yontem === 'kart' || yontem === 'havale' ? posId : null,
      arayan: arayan ?? '', belge_tipi: belge, dna_sifresi: dna, notlar, ileri_tarih: ileri ? new Date(ileri).toISOString() : '', ileri_otomatik: !ileriElle,
      satirlar: satirlar.map((x) => ({ urun_id: x.f.urun_id, adet: x.adet, ...(x.yaz ? { elle_fiyat: x.f.fiyat } : {}) })),
    }
    const yer = `siparis:${musteri.id}`
    const { data, error } = await sb.rpc('siparis_kaydet', { p: { ...govde, istek: istekNo(yer, govde) } })
    if (error) { hataKaydet(error); setKayit({ durum: 'hata', mesaj: hataMetni(error) }); return false }
    istekBitti(yer)
    if (ileri) void ileriYenile()
    const fis = (data as { fis_no: number }[])?.[0]?.fis_no
    const p = plasiyerler.find((x) => x.id === plasiyerId)
    const mesaj = `${ileri ? `İleri tarihli sipariş kaydedildi (${new Date(ileri).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })})` : 'Sipariş kaydedildi'} · fiş ${fis}${p ? ` · ${p.ad}` : ''}${!ileri && molaBitisi(plasiyerId) ? ` yemekte, ${molaBitisi(plasiyerId)} olunca gidecek` : ''}`
    if (gonderildi) { gonderildi(mesaj); return true } // kutu kapanır
    await musteriAc(musteri.id)
    setKayit({ durum: 'tamam', mesaj })
    return true
  }
  const kaydet = async () => { await kaydetAsil(ileri, ileriElle) }

  const temizle = sifirla

  // Enter / BUL: beklemeden arar, tek müşteri çıkarsa açar
  const hemenAra = () => { setGelenArama(null); return ara(arama, true) }
  const aramayiKapat = () => { aramaSirasi.current++; setAraniyor(false); setSonuclar([]) }
  const adresYaz = (alan: keyof AdresYazi, v: string) => setAdresYazi((x) => {
    const c = { ...x, [alan]: v }
    if (v === (adres?.[alan] ?? '')) delete c[alan]
    return Object.keys(c).length ? c : null
  })
  const adresVazgec = () => { setAdresYazi(null); setYeniYer(null) }
  const adresKaydet = async () => {
    if (!musteri || adresBekle) return
    setAdresBekle(true)
    const r = await adresiYaz()
    setAdresBekle(false)
    if (r.hata) { setKayit({ durum: 'hata', mesaj: r.hata }); return }
    setKayit({ durum: 'bos' })
    if (r.id) setAdresId(r.id)
    await musteriAc(musteri.id, true)
    setAdresYazi(null); setYeniYer(null)
  }

  return {
    arama, setArama: (v: string) => setArama(telefonYaz(v)), sonuclar, araniyor, bulunamadi: !!aramaSonu && !aramaSonu.hata && aramaSonu.q === arama && !sonuclar.length, aramaHatasi: !!aramaSonu?.hata && aramaSonu.q === arama, gelenArama, setGelenArama, musteri, musteriAc, bakiye, yenile: () => musteri && musteriAc(musteri.id, true), adresId, setAdresId: (id: number) => { setYeniYer(null); setAdresYazi(null); setAdresId(id); setAdresSor(false) }, adresSor, adres, semtler, yer, setYer: setYeniYer,
    fiyatlar, geciciGrup, setGeciciGrup: (id: number | null) => setGeciciGrup(id && id !== musteri?.grup_id ? id : null), gecmis, sonUrunler, bekleyen, baskaBekleyen, sekme, setSekme, gruplar, sepet, satirlar, toplam, ekle, adetYaz, fiyatYaz, tekrarla,
    plasiyerler, plasiyerId, deposuz, setPlasiyerId: plasiyerElle, secilecekler, digerVar, plasiyerSec, depolar, depoId, baskaDepo: depoId !== kendiDepo, setDepoId: (id: number) => setElDepo(id && id !== kendiDepo ? { yer: yerAnahtari, id } : null), poslar, odeme, setOdeme, yontem, setYontem, posId, setPosId,
    belge, setBelge, ileri, setIleri, ileriElle, setIleriElle, molaBitisi, dna, setDna, notlar, setNotlar, kayit, kaydet, ileriKaydet: kaydetAsil, bankaEksik: yontem === 'havale' && odeme !== 'cari' && !posId, temizle, aramaRef, bekleyenMusteri, arayan,
    hemenAra, aramayiKapat, adresYazi, adresYaz, adresVazgec, adresKaydet, adresBekle, adresDegisti: !!(yeniYer || adresYazi),
    taslak: { musteri: musteri?.id ?? bekleyenMusteri, adres: adresId, yer: yeniYer, sepet, elPlasiyer, elDepo, grup: geciciGrup, odeme, yontem, pos: posId, belge, ileri, ileriElle, dna, notlar, arama, gelen: gelenArama, arayan, elFiyat, adresYazi, adresSor } satisfies Taslak as Taslak,
  }
}
export type SiparisDurumu = ReturnType<typeof useSiparis>
