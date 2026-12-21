import { useCallback, useEffect, useRef, useState } from 'react'
import { sb, hataKaydet } from './supabase'
import { aramaDinle } from './arama'
import { cepHatDinle } from './cepHat'
import { yenilemeyiDurdur } from './guncelleme'
import type { Taslak } from './useSiparis'

// Tek sekmede yan yana açık siparişler; kutuda müşteri adı yazar. Her gelen arama bir kutu açar.
// Gönderilmeyen siparişler bu tarayıcıda saklanır: sekme kapanıp açılsa da kutular geri gelir.
export type Kutu = {
  id: number
  no?: string // telefonla geldiyse arayan numara
  goruldu: boolean // açılıp bakılmadıysa farklı renkte durur
  taslak?: Taslak // saklanan siparişten açıldıysa başlangıç hâli
  ad: string; bos: boolean; mesgul: boolean // kutunun içindeki sayfa bildirir
}
type Sakli = { aktif: number; kutular: { no?: string; goruldu: boolean; taslak: Taslak }[] }
let sayac = 0
const yeniKutu = (no?: string, goruldu = true, taslak?: Taslak): Kutu => ({ id: ++sayac, no, goruldu, taslak, ad: no ?? '', bos: !no && !taslak, mesgul: false })
const aramayiYaz = (no: string, kaynak: string) => { sb.from('arama').insert({ numara: no.replace(/\D/g, ''), kaynak }).then(({ error }) => error && hataKaydet(error)) }
export const ayniNo = (a: string | undefined, b: string) => !!a && a.replace(/\D/g, '').slice(-10) === b.replace(/\D/g, '').slice(-10)
const anahtar = (uid: string) => `siparis-kutulari:${uid}`
const oku = (uid: string): Sakli | null => {
  try {
    const s = JSON.parse(localStorage.getItem(anahtar(uid)) ?? 'null') as Sakli | null
    return Array.isArray(s?.kutular) && s.kutular.length ? { aktif: s.aktif, kutular: s.kutular.filter((k) => k?.taslak) } : null
  } catch { return null }
}
const bosDurum = () => { const k = yeniKutu(); return { liste: [k], aktif: k.id } }

// uid boşken (giriş yok, telefon görünümü) kutular çalışmaz
export function useKutular(uid: string | null, ekranda: boolean) {
  const [{ liste, aktif }, setDurum] = useState(bosDurum)
  const [sahip, setSahip] = useState(false) // saklanan kutuları yalnız bir sekme yönetir
  const [mesaj, setMesaj] = useState<{ metin: string } | null>(null)
  const ekrandaRef = useRef(ekranda)
  useEffect(() => { ekrandaRef.current = ekranda }, [ekranda])

  // yaz=false: aramayı telefondaki uygulama zaten kaydetti
  const aramaGeldi = useCallback((no: string, kaynak: string, yaz = true) => {
    if (yaz) aramayiYaz(no, kaynak)
    setDurum((d) => {
      // Aynı müşteri kutusu dururken tekrar aradı: yeni kutu açma, kutuyu yeniden dikkat çekici yap
      const var_ = d.liste.find((k) => ayniNo(k.no, no))
      if (var_) return { ...d, liste: d.liste.map((k) => (k === var_ && !(k.id === d.aktif && ekrandaRef.current) ? { ...k, goruldu: false } : k)) }
      // Ekrandaki kutu boşsa müşteri orada açılır; doluysa dokunulmaz, yeni kutu sırada bekler
      const bos = d.liste.find((k) => k.id === d.aktif && k.bos) ?? d.liste.find((k) => k.bos)
      const onde = bos?.id === d.aktif
      const y = yeniKutu(no, onde && ekrandaRef.current)
      return { liste: bos ? d.liste.map((k) => (k === bos ? y : k)) : [...d.liste, y], aktif: onde ? y.id : d.aktif }
    })
  }, [])

  // ---- Saklama ----
  const taslaklar = useRef(new Map<number, Taslak>())
  const sahipRef = useRef<string | null>(null)
  const son = useRef({ liste, aktif })
  const yaz = useCallback(() => {
    const u = sahipRef.current
    if (!u) return
    const dolu = son.current.liste.filter((k) => !k.bos && taslaklar.current.has(k.id))
    try {
      if (!dolu.length) localStorage.removeItem(anahtar(u))
      else localStorage.setItem(anahtar(u), JSON.stringify({ aktif: dolu.findIndex((k) => k.id === son.current.aktif), kutular: dolu.map((k) => ({ no: k.no, goruldu: k.goruldu, taslak: taslaklar.current.get(k.id)! })) } satisfies Sakli))
    } catch (e) { hataKaydet(e) }
  }, [])
  const taslakYaz = useCallback((id: number, t: Taslak) => { taslaklar.current.set(id, t); yaz() }, [yaz])
  useEffect(() => { son.current = { liste, aktif }; sahipRef.current = sahip ? uid : null; yaz() }, [liste, aktif, sahip, uid, yaz])

  // Saklanan kutuları geri getir. İkinci bir program sekmesi açılırsa sırasını bekler; ilk sekme kapanınca kutuları o devralır.
  useEffect(() => {
    if (!uid) return
    const birak = new AbortController()
    let coz = () => {}
    const geriGetir = () => {
      const s = oku(uid)
      setDurum((d) => {
        if (!s) return d
        const kendi = d.liste.filter((k) => !k.bos)
        // Saklanan kutudaki müşteri tam o sırada arıyorsa (arama sekmesi açıldıysa) iki kutu olmasın
        const gelen = s.kutular.map((k) => yeniKutu(k.no, k.goruldu, k.taslak))
        const fazla = kendi.filter((k) => !gelen.some((g) => k.no && ayniNo(g.no, k.no)))
        const aranan = gelen.find((g) => kendi.some((k) => k.no && ayniNo(g.no, k.no)))
        const l = [...gelen, ...fazla]
        return { liste: l, aktif: aranan?.id ?? fazla.find((k) => k.id === d.aktif)?.id ?? (gelen[s.aktif] ?? l[0]).id }
      })
      setSahip(true)
    }
    if (!navigator.locks) geriGetir()
    else navigator.locks.request(anahtar(uid), { signal: birak.signal }, () => {
      if (birak.signal.aborted) return
      geriGetir()
      return new Promise<void>((r) => { coz = r })
    }).catch((e) => { if ((e as Error).name !== 'AbortError') hataKaydet(e) })
    return () => {
      birak.abort(); coz()
      // Çıkış ya da telefon görünümü: saklananlar durur, ekrandakiler bırakılır
      sahipRef.current = null; setSahip(false); taslaklar.current.clear(); setDurum(bosDurum())
    }
  }, [uid])

  // Telefon çalınca açılan adres (program kapalıyken): ?no=... sabit hat (arayan.exe) · ?k=cep&no=... cep (Firefox eklentisi)
  useEffect(() => {
    if (!uid) return
    const q = new URLSearchParams(location.search)
    const no = q.get('no')
    if (no) {
      history.replaceState(null, '', `${location.pathname}${location.hash}`) // sayfa yenilenince aynı arama tekrar gelmesin
      aramaGeldi(no, q.get('k') === 'cep' ? 'cep' : 'sabit')
    }
    return aramaDinle(aramaGeldi)
  }, [uid, aramaGeldi])

  // Cebe gelen arama: telefondaki uygulama kaydeder, burada kutu açılır. Birden çok sekmede yalnız kutuları yöneten sekme açar.
  useEffect(() => (uid && sahip ? cepHatDinle((no) => aramaGeldi(no, 'cep', false)) : undefined), [uid, sahip, aramaGeldi])

  // Sayfaya girilince ekrandaki kutu görülmüş sayılır
  useEffect(() => { if (ekranda) setDurum((d) => (d.liste.some((k) => k.id === d.aktif && !k.goruldu) ? { ...d, liste: d.liste.map((k) => (k.id === d.aktif ? { ...k, goruldu: true } : k)) } : d)) }, [ekranda, aktif])

  // Üzerinde çalışılan, gönderilmekte olan ya da saklanamayan sipariş varken sayfa yeni sürüm için kendini yenilemesin
  const yenileme = !!uid && liste.some((k) => k.mesgul || (!k.bos && (!sahip || (ekranda && k.id === aktif))))
  useEffect(() => { yenilemeyiDurdur(yenileme); return () => yenilemeyiDurdur(false) }, [yenileme])
  useEffect(() => { if (!mesaj) return; const t = setTimeout(() => setMesaj(null), 8000); return () => clearTimeout(t) }, [mesaj])

  const sec = useCallback((id: number) => setDurum((d) => ({ liste: d.liste.map((k) => (k.id === id ? { ...k, goruldu: true } : k)), aktif: id })), [])
  const ekle = useCallback(() => setDurum((d) => { const k = d.liste.find((x) => x.bos) ?? yeniKutu(); return { liste: d.liste.includes(k) ? d.liste : [...d.liste, k], aktif: k.id } }), [])
  // WhatsApp listesinden seçilen kişi hemen öne gelir; kutusu zaten açıksa ona geçilir. Numarası yoksa adıyla aranır.
  const kisiAc = useCallback((no: string | null, ad: string) => setDurum((d) => {
    const var_ = no && d.liste.find((k) => ayniNo(k.no, no))
    if (var_) return { liste: d.liste.map((k) => (k === var_ ? { ...k, goruldu: true } : k)), aktif: var_.id }
    const y = no ? yeniKutu(no) : yeniKutu(undefined, true, { musteri: null, adres: null, yer: null, sepet: {}, elPlasiyer: null, odeme: 'tahsil_edilecek', yontem: '', pos: null, belge: 'belgesiz', ileri: '', dna: '', notlar: '', arama: ad, gelen: null })
    const bos = d.liste.find((k) => k.id === d.aktif && k.bos) ?? d.liste.find((k) => k.bos)
    return { liste: bos ? d.liste.map((k) => (k === bos ? y : k)) : [...d.liste, y], aktif: y.id }
  }), [])
  // Kapanan kutu ekrandaysa sıradaki ilk kutu, hiç kutu kalmadıysa boş sayfa gelir
  const kapat = useCallback((id: number) => {
    taslaklar.current.delete(id); yaz() // gönderilen sipariş hemen silinir, yeniden açılışta tekrar çıkmaz
    setDurum((d) => {
      const kalan = d.liste.filter((k) => k.id !== id)
      if (!kalan.length) kalan.push(yeniKutu())
      return { liste: kalan, aktif: d.aktif === id ? kalan[0].id : d.aktif }
    })
  }, [yaz])
  const gonderildi = useCallback((id: number, metin: string) => { setMesaj({ metin }); kapat(id) }, [kapat])
  const bildir = useCallback((id: number, b: Pick<Kutu, 'ad' | 'bos' | 'mesgul'> & { no?: string }) => setDurum((d) => ({ ...d, liste: d.liste.map((k) => (k.id === id ? { ...k, ...b } : k)) })), [])
  return { liste, aktif, mesaj: mesaj?.metin ?? '', sec, ekle, kisiAc, kapat, gonderildi, bildir, taslakYaz }
}
export type Kutular = ReturnType<typeof useKutular>
