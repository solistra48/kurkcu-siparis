import { siparisIzle } from '../lib/canli'
import { useCallback, useEffect, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { bildirimGoster, bip } from '../lib/bildirim'
import { adSoyad, hataMetni, saat, tarih, tl, buyuk } from '../lib/format'

type Kayit = {
  id: number; fis_no: number; ileri_tarih: string; notlar: string | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null } | null; plasiyer: { ad: string } | null
  satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[]
}

// "Bana pencere aç" seçilen ileri tarihli siparişin saati gelince hangi sayfada olunursa olunsun açılır
export default function SaatiGelen() {
  const [liste, setListe] = useState<Kayit[]>([])
  const [hata, setHata] = useState('')
  const [mesgul, setMesgul] = useState(false)
  const gorulen = useRef(new Set<string>())
  const eldeki = useRef<Kayit[]>([])
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('siparis').select('id, fis_no, ileri_tarih, notlar, musteri:musteri_id(ad, soyad, unvan), plasiyer:plasiyer_id(ad), satirlar:siparis_satir(adet, birim_fiyat, urun:urun_id(ad))')
      .eq('ileri_bekliyor', true).eq('ileri_otomatik', false).in('durum', ['yeni']).lte('ileri_tarih', new Date().toISOString()).order('ileri_tarih')
    if (error) return // bağlantı koptuysa bir sonraki denemede gelir
    const l = (data ?? []) as unknown as Kayit[]
    const yeni = l.filter((k) => !gorulen.current.has(`${k.id}-${k.ileri_tarih}`))
    yeni.forEach((k) => gorulen.current.add(`${k.id}-${k.ileri_tarih}`))
    if (yeni.length) { bip(); for (const k of yeni.slice(0, 3)) void bildirimGoster('Siparişin saati geldi', adSoyad(k.musteri ?? {}), `ileri-${k.id}`) }
    setListe(l); eldeki.current = l
  }, [])
  useEffect(() => {
    void yukle()
    const t = setInterval(yukle, 30_000) // saatin gelmesi bir değişiklik değildir, yoklanır
    const birak = siparisIzle({ ilgili: (o) => eldeki.current.some((x) => x.id === o.id), yenile: () => void yukle(), gizliyken: true })
    return () => { clearInterval(t); birak() }
  }, [yukle])
  const yap = async (is: PromiseLike<{ error: unknown }>) => {
    setMesgul(true); setHata('')
    const { error } = await is
    if (error) { hataKaydet(error); setHata(hataMetni(error)) }
    await yukle(); setMesgul(false)
  }
  if (!liste.length) return null
  return (
    <section className="saati-gelen" role="alertdialog" aria-label="Saati gelen siparişler">
      <div className="sg-ust">Saati gelen sipariş{liste.length > 1 ? `ler (${liste.length})` : ''}</div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <div className="sg-liste">
        {liste.map((k) => (
          <div key={k.id} className="sg-kart">
            <div className="sg-ad"><b>{adSoyad(k.musteri ?? {})}</b><b>{tarih(k.ileri_tarih)} {saat(k.ileri_tarih)}</b></div>
            <span>{k.satirlar.map((s) => `${Number(s.adet)} × ${s.urun?.ad ?? ''}`).join(', ')} · {tl(k.satirlar.reduce((t, s) => t + Number(s.adet) * Number(s.birim_fiyat), 0))}</span>
            <span>Plasiyer: <b>{buyuk(k.plasiyer?.ad ?? 'Atanmamış')}</b> · fiş {k.fis_no}</span>
            {k.notlar && <span>Not: {k.notlar}</span>}
            <div className="sg-tus">
              <button className="k-btn yesil" disabled={mesgul} onClick={() => yap(sb.rpc('ileri_siparis_gonder', { p_siparis: k.id }))}>Plasiyere Gönder</button>
              <button className="k-btn beyaz" disabled={mesgul} onClick={() => yap(sb.from('siparis').update({ ileri_tarih: new Date(Date.now() + 15 * 60_000).toISOString() }).eq('id', k.id).eq('ileri_bekliyor', true))}>15 dk Sonra Hatırlat</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
