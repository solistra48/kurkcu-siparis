import { buyuk } from '../lib/format'
import { useEffect, useState } from 'react'
import { sb } from '../lib/supabase'
import { acikSemt, type Semt, type Yer } from '../lib/useSiparis'

type Ad = { id: number; ad: string }
const secenekler = (l: Ad[]) => l.map((x) => <option key={x.id} value={x.id}>{buyuk(x.ad)}</option>)

// Sipariş alırken semt, mahalle ve sokak seçimi; semt değişince mahalle ve sokak boşalır
export default function YerSecimi({ semtler, yer, sec, kapali, sinif, etiket }: { semtler: Semt[]; yer: Yer; sec: (y: Yer) => void; kapali: boolean; sinif: string; etiket?: string }) {
  const [mahalleler, setMahalleler] = useState<Ad[]>([])
  const [sokaklar, setSokaklar] = useState<Ad[]>([])
  useEffect(() => {
    let iptal = false
    setMahalleler([])
    if (yer.semt) sb.from('mahalle').select('id, ad').eq('semt_id', yer.semt).order('ad').then(({ data }) => { if (!iptal) setMahalleler(data ?? []) })
    return () => { iptal = true }
  }, [yer.semt])
  useEffect(() => {
    let iptal = false
    setSokaklar([])
    if (yer.mahalle) sb.from('sokak').select('id, ad').eq('mahalle_id', yer.mahalle).order('ad').then(({ data }) => { if (!iptal) setSokaklar(data ?? []) })
    return () => { iptal = true }
  }, [yer.mahalle])
  const no = (v: string) => Number(v) || null
  const ad = (v: string) => (etiket ? <label className={etiket}>{v}</label> : null)
  return <>
    <select className={sinif} aria-label="Semt" disabled={kapali} value={yer.semt ?? ''} onChange={(e) => sec({ semt: no(e.target.value), mahalle: null, sokak: null })}><option value="">{etiket ? '' : 'Semt'}</option>{secenekler(acikSemt(semtler, yer.semt))}</select>
    {ad('MAH.')}
    <select className={sinif} aria-label="Mahalle" disabled={kapali || !yer.semt} value={yer.mahalle ?? ''} onChange={(e) => sec({ ...yer, mahalle: no(e.target.value), sokak: null })}><option value="">{etiket ? '' : 'Mahalle'}</option>{secenekler(mahalleler)}</select>
    {ad('SOK.')}
    <select className={sinif} aria-label="Sokak" disabled={kapali || !yer.mahalle} value={yer.sokak ?? ''} onChange={(e) => sec({ ...yer, sokak: no(e.target.value) })}><option value="">{etiket ? '' : 'Sokak'}</option>{secenekler(sokaklar)}</select>
  </>
}
