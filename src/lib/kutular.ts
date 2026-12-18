import { useCallback, useEffect, useRef, useState } from 'react'
import { sb, hataKaydet } from './supabase'
import { aramaDinle } from './arama'
import { yenilemeyiDurdur } from './guncelleme'

// Tek sekmede yan yana açık siparişler ("Sipariş 1", "Sipariş 2" …). Her gelen arama bir kutu açar.
export type Kutu = {
  id: number
  no?: string // telefonla geldiyse arayan numara
  goruldu: boolean // açılıp bakılmadıysa farklı renkte durur
  ad: string; bos: boolean; sepetli: boolean // kutunun içindeki sayfa bildirir
}
let sayac = 0
const yeniKutu = (no?: string, goruldu = true): Kutu => ({ id: ++sayac, no, goruldu, ad: no ?? '', bos: !no, sepetli: false })
const aramayiYaz = (no: string, kaynak: string) => { sb.from('arama').insert({ numara: no.replace(/\D/g, ''), kaynak }).then(({ error }) => error && hataKaydet(error)) }
const ayniNo = (a: string | undefined, b: string) => !!a && a.replace(/\D/g, '').slice(-10) === b.replace(/\D/g, '').slice(-10)

export function useKutular(acik: boolean, ekranda: boolean) {
  const [{ liste, aktif }, setDurum] = useState(() => { const k = yeniKutu(); return { liste: [k], aktif: k.id } })
  const [mesaj, setMesaj] = useState<{ metin: string } | null>(null)
  const ekrandaRef = useRef(ekranda)
  useEffect(() => { ekrandaRef.current = ekranda }, [ekranda])

  const aramaGeldi = useCallback((no: string, kaynak: string) => {
    aramayiYaz(no, kaynak)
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

  // Telefon çalınca açılan adres (program kapalıyken): ?no=... sabit hat (arayan.exe) · ?k=cep&no=... cep (Firefox eklentisi)
  useEffect(() => {
    if (!acik) return
    const q = new URLSearchParams(location.search)
    const no = q.get('no')
    if (no) {
      history.replaceState(null, '', `${location.pathname}${location.hash}`) // sayfa yenilenince aynı arama tekrar gelmesin
      aramaGeldi(no, q.get('k') === 'cep' ? 'cep' : 'sabit')
    }
    return aramaDinle(aramaGeldi)
  }, [acik, aramaGeldi])

  // Sayfaya girilince ekrandaki kutu görülmüş sayılır
  useEffect(() => { if (ekranda) setDurum((d) => (d.liste.some((k) => k.id === d.aktif && !k.goruldu) ? { ...d, liste: d.liste.map((k) => (k.id === d.aktif ? { ...k, goruldu: true } : k)) } : d)) }, [ekranda, aktif])

  // Bekleyen sipariş varken sayfa kendini yenilemesin, yanlışlıkla kapatılırsa sorsun
  const dolu = acik && liste.some((k) => !k.bos)
  const sepetli = acik && liste.some((k) => k.sepetli)
  useEffect(() => { yenilemeyiDurdur(dolu); return () => yenilemeyiDurdur(false) }, [dolu])
  useEffect(() => {
    if (!sepetli) return
    const sor = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', sor)
    return () => removeEventListener('beforeunload', sor)
  }, [sepetli])
  useEffect(() => { if (!mesaj) return; const t = setTimeout(() => setMesaj(null), 8000); return () => clearTimeout(t) }, [mesaj])

  const sec = useCallback((id: number) => setDurum((d) => ({ liste: d.liste.map((k) => (k.id === id ? { ...k, goruldu: true } : k)), aktif: id })), [])
  const ekle = useCallback(() => setDurum((d) => { const k = d.liste.find((x) => x.bos) ?? yeniKutu(); return { liste: d.liste.includes(k) ? d.liste : [...d.liste, k], aktif: k.id } }), [])
  // Kapanan kutu ekrandaysa sıradaki ilk kutu, hiç kutu kalmadıysa boş sayfa gelir
  const kapat = useCallback((id: number) => setDurum((d) => {
    const kalan = d.liste.filter((k) => k.id !== id)
    if (!kalan.length) kalan.push(yeniKutu())
    return { liste: kalan, aktif: d.aktif === id ? kalan[0].id : d.aktif }
  }), [])
  const gonderildi = useCallback((id: number, metin: string) => { setMesaj({ metin }); kapat(id) }, [kapat])
  const bildir = useCallback((id: number, b: Pick<Kutu, 'ad' | 'bos' | 'sepetli'> & { no?: string }) => setDurum((d) => ({ ...d, liste: d.liste.map((k) => (k.id === id ? { ...k, ...b } : k)) })), [])
  return { liste, aktif, mesaj: mesaj?.metin ?? '', sec, ekle, kapat, gonderildi, bildir }
}
export type Kutular = ReturnType<typeof useKutular>
