import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, saat, tarih, dakikaGecti, hataMetni, telefonGoster } from '../lib/format'

type Detay = {
  id: number; fis_no: number; durum: string; olusturuldu: string; ileri_tarih: string | null; notlar: string | null
  urunler: string | null; tutar: number; odeme_durumu: string; plasiyer_id: number | null
}
type Plasiyer = { ad: string; telefon: string | null }

const durumAd = (d: string) => (d === 'yolda' ? 'Yolda' : 'Henüz çıkmadı')
const odemeAd = (o: string) => (o === 'cari' ? 'Cari' : o === 'tahsil_edildi' ? 'Ödendi' : 'Tahsil edilecek')

// Arayan müşterinin bekleyen siparişlerinin ayrıntısı: ne zaman verildi, kim götürüyor, kaç kez tekrar aradı
export function BekleyenSiparisler({ idler, klasik, arayan }: { idler: number[]; klasik?: boolean; arayan?: string | null }) {
  return <>{idler.map((id) => <Panel key={id} id={id} klasik={klasik} arayan={arayan} />)}</>
}

function Panel({ id, klasik, arayan }: { id: number; klasik?: boolean; arayan?: string | null }) {
  const [d, setD] = useState<Detay | null>(null)
  const [pl, setPl] = useState<Plasiyer | null>(null)
  const [aramalar, setAramalar] = useState<string[]>([])
  const [mesaj, setMesaj] = useState('')

  const yukle = useCallback(async () => {
    const [s, u] = await Promise.all([
      sb.from('plasiyer_siparisleri').select('id, fis_no, durum, olusturuldu, ileri_tarih, notlar, urunler, tutar, odeme_durumu, plasiyer_id').eq('id', id).maybeSingle(),
      sb.from('siparis_uyari').select('zaman').eq('siparis_id', id).order('zaman'),
    ])
    if (s.error) { hataKaydet(s.error); return }
    const det = s.data as Detay | null
    setD(det); setAramalar((u.data ?? []).map((x) => x.zaman as string))
    if (det?.plasiyer_id) {
      const p = await sb.from('plasiyer').select('ad, telefon').eq('id', det.plasiyer_id).maybeSingle()
      setPl(p.data as Plasiyer | null)
    } else setPl(null)
  }, [id])
  useEffect(() => {
    yukle()
    const k = sb.channel(`bekleyen-${id}-${Math.random()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'siparis_uyari', filter: `siparis_id=eq.${id}` }, () => yukle())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'siparis', filter: `id=eq.${id}` }, () => yukle())
      .subscribe()
    return () => { sb.removeChannel(k) }
  }, [id, yukle])

  const tekrarAradi = async () => {
    const { error } = await sb.rpc('siparis_tekrar_aradi', { p_siparis: id, p_arayan: arayan ?? null })
    if (error) { hataKaydet(error); setMesaj(hataMetni(error)); return }
    setMesaj('Plasiyere bildirildi.'); yukle()
  }

  if (!d) return null
  const dk = dakikaGecti(d.ileri_tarih && new Date(d.ileri_tarih) > new Date(d.olusturuldu) ? d.ileri_tarih : d.olusturuldu)
  const bugun = new Date(d.olusturuldu).toDateString() === new Date().toDateString()
  return (
    <div className={klasik ? 'k-uyari turuncu bekleyen' : 'uyari turuncu bekleyen'}>
      <div className="b-ust">
        <b>Bekleyen sipariş · fiş {d.fis_no}</b>
        <span className={`etiket ${dk >= 45 ? 'kirmizi' : ''}`}>{durumAd(d.durum)} · {dk} dk</span>
      </div>
      <div className="b-satirlar">
        <span>Sipariş:</span><b>{bugun ? '' : `${tarih(d.olusturuldu)} `}{saat(d.olusturuldu)}{d.ileri_tarih ? ` (ileri tarih: ${tarih(d.ileri_tarih)} ${saat(d.ileri_tarih)})` : ''}</b>
        <span>Ürünler:</span><b>{d.urunler} · {tl(d.tutar)} · {odemeAd(d.odeme_durumu)}</b>
        <span>Plasiyer:</span><b>{pl ? <>{pl.ad}{pl.telefon && <> · <a href={`tel:${pl.telefon}`}>{telefonGoster(pl.telefon)}</a></>}</> : 'Atanmamış'}</b>
        {d.notlar && <><span>Not:</span><b>{d.notlar}</b></>}
        <span>Aramalar:</span>
        <b>{saat(d.olusturuldu)} sipariş{aramalar.map((z) => ` · ${saat(z)} tekrar aradı`).join('')}{aramalar.length > 1 ? ` (${aramalar.length} kez)` : ''}</b>
      </div>
      <div>
        {mesaj ? <b>{mesaj}</b> : <button className={klasik ? 'k-btn kirmizi' : 'dugme'} style={{ padding: klasik ? '3px 10px' : '5px 10px', fontSize: 12 }} onClick={tekrarAradi}>Tekrar aradı, plasiyere bildir</button>}
      </div>
    </div>
  )
}
