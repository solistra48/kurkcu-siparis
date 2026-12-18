import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { aramaDinle, aramaSekmesiMi } from './arama'
import { sb, hataKaydet } from './supabase'
import { hataMetni } from './format'

export type Sonuc = { id: number; mava_kodu: string | null; ad: string | null; soyad: string | null; grup: string | null; cari_verilir: boolean; telefon: string | null; adres: string | null; semt: string | null }
export type Adres = { id: number; tip: string | null; metin: string | null; tarif: string | null; apartman: string | null; dis_kapi: string | null; ic_kapi: string | null; varsayilan: boolean; enlem: number | null; boylam: number | null; semt: { id: number; ad: string; plasiyer_id: number | null } | null; mahalle: { id: number; ad: string } | null; sokak: { id: number; ad: string } | null }
export type Semt = { id: number; ad: string; plasiyer_id: number | null }
export type Yer = { semt: number | null; mahalle: number | null; sokak: number | null }
export type Musteri = { id: number; aktif: boolean; mava_kodu: string | null; ad: string | null; soyad: string | null; unvan: string | null; cari_verilir: boolean; notlar: string | null; grup: { ad: string } | null; adresler: Adres[]; telefonlar: { numara: string; ana: boolean }[] }
export type Fiyat = { urun_id: number; ad: string; grup: string | null; grup_sira: number; fiyat: number; normal_fiyat: number; kaynak: 'ozel' | 'grup' | 'normal' }
export type Plasiyer = { id: number; ad: string; bolge_id: number | null; bolge: { ad: string } | null; depo: { ad: string }[] }
export type GecmisSiparis = { id: number; fis_no: number; durum: string; olusturuldu: string; satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[] }
export type OdemeDurumu = 'tahsil_edilecek' | 'tahsil_edildi' | 'cari'
export type Belge = 'belgesiz' | 'yazarkasa' | 'irsaliye' | 'fatura'
export type Yontem = '' | 'nakit' | 'kart' | 'havale'

export const urunKisa = (ad: string) => ad.replace(/^BOZDOĞAN MADRAN /, '').replace(/ LPG/, '').toLocaleLowerCase('tr-TR').replace(/(^|\s)\S/g, (h) => h.toLocaleUpperCase('tr-TR'))

// Sipariş Al ekranının bütün işi burada; "Yeni" ve "Klasik" görünüm aynı mantığı kullanır
// bosalt: kayıttan sonra sayfa tamamen boşalır, sadece "kaydedildi" yazısı kalır (telefon ekranı kendi onay sayfasını gösterir)
export function useSiparis({ bosalt = false } = {}) {
  const [arama, setArama] = useState('')
  const [sonuclar, setSonuclar] = useState<Sonuc[]>([])
  const [araniyor, setAraniyor] = useState(false)
  const [gelenArama, setGelenArama] = useState<string | null>(null)
  const [musteri, setMusteri] = useState<Musteri | null>(null)
  const [adresId, setAdresId] = useState<number | null>(null)
  const [fiyatlar, setFiyatlar] = useState<Fiyat[]>([])
  const [gecmis, setGecmis] = useState<GecmisSiparis[]>([])
  const [bakiye, setBakiye] = useState<number | null>(null)
  const [sekme, setSekme] = useState<string>('')
  const [sepet, setSepet] = useState<Record<number, number>>({})
  const [plasiyerler, setPlasiyerler] = useState<Plasiyer[]>([])
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  const [plasiyerId, setPlasiyerId] = useState<number | null>(null)
  const [odeme, setOdeme] = useState<OdemeDurumu>('tahsil_edilecek')
  const [yontem, setYontem] = useState<Yontem>('')
  const [posId, setPosId] = useState<number | null>(null)
  const [belge, setBelge] = useState<Belge>('belgesiz')
  const [ileri, setIleri] = useState('')
  const [dna, setDna] = useState('')
  const [notlar, setNotlar] = useState('')
  const [semtler, setSemtler] = useState<Semt[]>([])
  const [yeniYer, setYeniYer] = useState<Yer | null>(null) // siparişte değiştirilen semt/mahalle/sokak; sipariş kaydedilince adrese yazılır
  const [kayit, setKayit] = useState<{ durum: 'bos' | 'kaydediliyor' | 'tamam' | 'hata'; mesaj?: string }>({ durum: 'bos' })
  const aramaRef = useRef<HTMLInputElement>(null)
  const mesgul = useRef(false) // az önce arama alındı, ekran daha dolmadı

  useEffect(() => {
    sb.from('plasiyer').select('id, ad, bolge_id, bolge(ad), depo(ad)').eq('aktif', true).neq('tur', 'tahsilatci').order('id')
      .then(({ data, error }) => { if (error) hataKaydet(error); else setPlasiyerler(data as unknown as Plasiyer[]) })
    sb.from('semt').select('id, ad, plasiyer_id').order('ad').then(({ data, error }) => { if (error) hataKaydet(error); else setSemtler(data as Semt[]) })
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
  }, [])

  const musteriAc = useCallback(async (id: number, sepetiKoru = false) => {
    setSonuclar([])
    if (!sepetiKoru) { setYeniYer(null); setKayit({ durum: 'bos' }); setSepet({}); setNotlar(''); setDna(''); setIleri(''); setOdeme('tahsil_edilecek'); setYontem(''); setPosId(null) }
    const [m, f, g, b] = await Promise.all([
      sb.from('musteri').select('id, aktif, mava_kodu, ad, soyad, unvan, cari_verilir, notlar, grup:musteri_grubu(ad), adresler:adres(id, tip, metin, tarif, apartman, dis_kapi, ic_kapi, varsayilan, enlem, boylam, semt(id, ad, plasiyer_id), mahalle(id, ad), sokak(id, ad)), telefonlar:musteri_telefon(numara, ana)').eq('id', id).single(),
      sb.rpc('musteri_fiyatlari', { p_musteri: id }),
      sb.from('siparis').select('id, fis_no, durum, olusturuldu, satirlar:siparis_satir(adet, birim_fiyat, urun(ad))').eq('musteri_id', id).neq('durum', 'iptal').order('olusturuldu', { ascending: false }).limit(4),
      sb.rpc('musteri_bakiye', { p_musteri: id }),
    ])
    if (m.error) { hataKaydet(m.error); setKayit({ durum: 'hata', mesaj: hataMetni(m.error) }); return }
    const mm = m.data as unknown as Musteri
    mm.adresler.sort((a, b) => Number(b.varsayilan) - Number(a.varsayilan))
    setMusteri(mm)
    setFiyatlar((f.data ?? []) as Fiyat[])
    setGecmis((g.data ?? []) as unknown as GecmisSiparis[])
    setBakiye(b.error ? null : Number(b.data))
    setAdresId((onceki) => mm.adresler.some((a) => a.id === onceki) ? onceki : mm.adresler[0]?.id ?? null)
    setSekme((onceki) => sepetiKoru && onceki ? onceki : ((f.data ?? []) as Fiyat[])[0]?.grup ?? '')
  }, [])

  const ara = useCallback(async (q: string, otomatikAc = false) => {
    if (q.trim().length < 2) { setSonuclar([]); return }
    setAraniyor(true)
    const { data, error } = await sb.rpc('musteri_ara', { q })
    setAraniyor(false)
    if (error) { hataKaydet(error); return }
    const s = (data ?? []) as Sonuc[]
    if (otomatikAc && s.length === 1) musteriAc(s[0].id)
    else setSonuclar(s)
  }, [musteriAc])

  // Telefon çalınca açılan adres: ?no=05321234567
  useEffect(() => {
    // Sabit hat (arayan.exe): ?no=...  ·  Cep (Firefox eklentisi): ?k=cep&no=...
    const q = new URLSearchParams(location.search)
    const no = q.get('no')
    if (!no) return
    const kaynak = q.get('k') === 'cep' ? 'cep' : 'sabit'
    // Sayfa yenilenince aynı arama tekrar kaydedilmesin
    history.replaceState(null, '', `${location.pathname}${location.hash}`)
    sessionStorage.setItem('aramaSekmesi', '1')
    setGelenArama(no); setArama(no)
    sb.from('arama').insert({ numara: no.replace(/\D/g, ''), kaynak }).then(({ error }) => error && hataKaydet(error))
    ara(no, true)
  }, [ara])

  useEffect(() => {
    if (gelenArama && arama === gelenArama) return
    const t = setTimeout(() => ara(arama), 300)
    return () => clearTimeout(t)
  }, [arama, ara, gelenArama])

  // Telefon çalınca açılan sekme, sipariş kaydedilince fiş no'yu kısa süre gösterip kapanır. Elle açılan sekme kapanmaz, boş sayfaya döner.
  // Bu arada yeni müşteri aranır ya da açılırsa kapanmaz. Tarayıcı izin vermezse boş sayfa kalır.
  useEffect(() => {
    if (!bosalt || kayit.durum !== 'tamam' || musteri || arama || !aramaSekmesiMi()) return
    const t = setTimeout(() => window.close(), 1500)
    return () => clearTimeout(t)
  }, [bosalt, kayit.durum, musteri, arama])

  const adres = musteri?.adresler.find((a) => a.id === adresId) ?? null
  const yer: Yer = yeniYer ?? { semt: adres?.semt?.id ?? null, mahalle: adres?.mahalle?.id ?? null, sokak: adres?.sokak?.id ?? null }
  const semtPlasiyeri = yeniYer ? semtler.find((x) => x.id === yer.semt)?.plasiyer_id : adres?.semt?.plasiyer_id
  // Semt değişince plasiyer (ve onun deposu) kendiliğinden değişir; sonradan elle seçilen plasiyer korunur
  useEffect(() => {
    const p = plasiyerler.find((x) => x.id === semtPlasiyeri) ?? plasiyerler.find((x) => x.ad === 'Dükkan Hesabı')
    setPlasiyerId(p?.id ?? null)
  }, [musteri?.id, adresId, yer.semt, semtPlasiyeri, plasiyerler])

  const gruplar = useMemo(() => [...new Set(fiyatlar.map((f) => f.grup ?? 'Diğer'))], [fiyatlar])
  const fiyatMap = useMemo(() => Object.fromEntries(fiyatlar.map((f) => [f.urun_id, f])), [fiyatlar])
  const satirlar = Object.entries(sepet).map(([id, adet]) => ({ f: fiyatMap[Number(id)], adet })).filter((x) => x.f)
  const toplam = satirlar.reduce((s, x) => s + Number(x.f.fiyat) * x.adet, 0)
  const bekleyen = gecmis.filter((g) => g.durum === 'yeni' || g.durum === 'yolda')
  const ekle = (id: number, d = 1) => setSepet((s) => { const n = Math.round(((s[id] ?? 0) + d) * 2) / 2; const c = { ...s }; if (n <= 0) delete c[id]; else c[id] = n; return c })
  const adetYaz = (id: number, n: number) => setSepet((s) => { const c = { ...s }; if (!(n > 0)) delete c[id]; else c[id] = Math.round(n * 2) / 2; return c })

  const tekrarla = (g: GecmisSiparis) => {
    const yeni: Record<number, number> = {}
    for (const s of g.satirlar) {
      const f = fiyatlar.find((x) => x.ad === s.urun?.ad)
      if (f) yeni[f.urun_id] = (yeni[f.urun_id] ?? 0) + Number(s.adet)
    }
    setSepet(yeni)
  }

  const sifirla = () => {
    setMusteri(null); setAdresId(null); setYeniYer(null); setBakiye(null); setFiyatlar([]); setGecmis([]); setSekme(''); setSepet({})
    setOdeme('tahsil_edilecek'); setYontem(''); setPosId(null); setBelge('belgesiz'); setIleri(''); setDna(''); setNotlar('')
    setArama(''); setGelenArama(null); setSonuclar([]); setKayit({ durum: 'bos' })
    history.replaceState(null, '', location.pathname + location.hash)
    aramaRef.current?.focus()
  }

  const kaydet = async () => {
    if (!musteri || satirlar.length === 0 || kayit.durum === 'kaydediliyor') return
    setKayit({ durum: 'kaydediliyor' })
    let siparisAdresi = adresId
    if (yeniYer) {
      const alan = { semt_id: yeniYer.semt, mahalle_id: yeniYer.mahalle, sokak_id: yeniYer.sokak }
      const a = adresId ? await sb.from('adres').update(alan).eq('id', adresId).select('id').single() : await sb.from('adres').insert({ ...alan, musteri_id: musteri.id, varsayilan: true }).select('id').single()
      if (a.error) { hataKaydet(a.error); setKayit({ durum: 'hata', mesaj: `Semt kaydedilemedi: ${hataMetni(a.error)}` }); return }
      siparisAdresi = a.data.id
      // Sipariş kaydı hata verip tekrar denenirse ikinci adres açılmasın
      if (!adresId) setAdresId(a.data.id)
    }
    const { data, error } = await sb.rpc('siparis_kaydet', { p: {
      musteri_id: musteri.id, adres_id: siparisAdresi, plasiyer_id: plasiyerId, odeme_durumu: odeme, odeme_yontemi: yontem, pos_id: yontem === 'kart' ? posId : null,
      belge_tipi: belge, dna_sifresi: dna, notlar, ileri_tarih: ileri ? new Date(ileri).toISOString() : '',
      satirlar: satirlar.map((x) => ({ urun_id: x.f.urun_id, adet: x.adet })),
    } })
    if (error) { hataKaydet(error); setKayit({ durum: 'hata', mesaj: hataMetni(error) }); return }
    const fis = (data as { fis_no: number }[])?.[0]?.fis_no
    const p = plasiyerler.find((x) => x.id === plasiyerId)
    const mesaj = `Sipariş kaydedildi · fiş ${fis}${p ? ` · ${p.ad}` : ''}`
    if (bosalt) sifirla(); else await musteriAc(musteri.id)
    setKayit({ durum: 'tamam', mesaj })
  }

  const temizle = sifirla

  // Telefon çalınca: bu sayfa boşsa arayan müşteri burada açılır, doluysa arama temiz sekmede kalır
  const bosMu = useRef<() => boolean>(() => false)
  const aramaAl = useRef((_no: string, _kaynak: string) => {})
  useEffect(() => {
    bosMu.current = () => !musteri && !arama && !satirlar.length && !notlar && !mesgul.current && kayit.durum !== 'kaydediliyor' && !(kayit.durum === 'tamam' && aramaSekmesiMi())
    aramaAl.current = (no, kaynak) => {
      mesgul.current = true; setTimeout(() => { mesgul.current = false }, 1000)
      sifirla(); setGelenArama(no); setArama(no)
      sb.from('arama').insert({ numara: no.replace(/\D/g, ''), kaynak }).then(({ error }) => error && hataKaydet(error))
      ara(no, true)
    }
  })
  useEffect(() => (bosalt ? aramaDinle(() => bosMu.current(), (no, k) => aramaAl.current(no, k)) : undefined), [bosalt])

  return {
    arama, setArama, sonuclar, araniyor, gelenArama, setGelenArama, musteri, musteriAc, bakiye, yenile: () => musteri && musteriAc(musteri.id, true), adresId, setAdresId: (id: number) => { setYeniYer(null); setAdresId(id) }, adres, semtler, yer, setYer: setYeniYer,
    fiyatlar, gecmis, bekleyen, sekme, setSekme, gruplar, sepet, satirlar, toplam, ekle, adetYaz, tekrarla,
    plasiyerler, plasiyerId, setPlasiyerId, poslar, odeme, setOdeme, yontem, setYontem, posId, setPosId,
    belge, setBelge, ileri, setIleri, dna, setDna, notlar, setNotlar, kayit, kaydet, temizle, aramaRef,
  }
}
export type SiparisDurumu = ReturnType<typeof useSiparis>
