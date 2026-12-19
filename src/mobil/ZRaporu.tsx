import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl } from '../lib/format'
import { tupSira } from '../lib/tup'

// O gün teslim edilen siparişlerden nakit ödenenler: yazarkasada kesilecek fişin dökümü.
// Cari borç tahsilatı fişe girmez; faturalı satış zaten faturalandığı için ayrı gösterilir.
type Sip = { id: number; fis_no: number; belge_tipi: string
  satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[]; odemeler: { tutar: number; yontem: string; durum: string; zaman: string }[] }
type Kalem = { ad: string; adet: number; fiyat: number }
const kurus = (n: number) => Math.round(n * 100) / 100
const sayi = (n: number) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 })

export function zHesapla(l: Sip[], bas: string, bit: string) {
  const kalemler = new Map<string, Kalem>(), parcali: { fis: number; urunler: string; tutar: number; nakit: number }[] = []
  let toplam = 0, faturali = 0
  for (const s of l) {
    const satir = s.satirlar.map((x) => ({ ad: x.urun?.ad ?? 'Ürün', adet: Number(x.adet), fiyat: Number(x.birim_fiyat) })).filter((x) => x.adet * x.fiyat > 0)
    const tutar = kurus(satir.reduce((t, x) => t + x.adet * x.fiyat, 0))
    // Siparişin üstünde alınan para satış değil, cari tahsilattır
    const nakit = Math.min(tutar, kurus(s.odemeler.filter((o) => o.yontem === 'nakit' && o.durum !== 'silindi' && o.zaman && +new Date(o.zaman) >= +new Date(bas) && +new Date(o.zaman) < +new Date(bit)).reduce((t, o) => t + Number(o.tutar), 0)))
    if (nakit <= 0) continue
    if (['fatura', 'irsaliye'].includes(s.belge_tipi)) { faturali += nakit; continue }
    toplam += nakit
    if (nakit < tutar) parcali.push({ fis: s.fis_no, urunler: satir.map((x) => `${sayi(x.adet)} x ${x.ad}`).join(', '), tutar, nakit })
    else for (const x of satir) {
      const a = `${x.ad}|${x.fiyat}`, k = kalemler.get(a)
      if (k) k.adet += x.adet; else kalemler.set(a, { ...x })
    }
  }
  return { kalemler: [...kalemler.values()].sort((a, b) => tupSira(a.ad) - tupSira(b.ad) || a.ad.localeCompare(b.ad, 'tr') || b.fiyat - a.fiyat), parcali, toplam: kurus(toplam), faturali: kurus(faturali) }
}

export default function ZRaporu({ plasiyer, gun, nakit }: { plasiyer: number; gun: string; nakit: number }) {
  const [z, setZ] = useState<ReturnType<typeof zHesapla> | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const bas = `${gun}T00:00:00+03:00`, bit = new Date(+new Date(bas) + 864e5).toISOString()
    const { data, error } = await sb.from('siparis')
      .select('id, fis_no, belge_tipi, satirlar:siparis_satir(adet, birim_fiyat, urun:urun_id(ad)), odemeler:tahsilat(tutar, yontem, durum, zaman)')
      .eq('plasiyer_id', plasiyer).eq('durum', 'teslim').eq('tip', 'siparis').gte('teslim_zamani', new Date(bas).toISOString()).lt('teslim_zamani', bit).order('id')
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setZ(zHesapla((data ?? []) as unknown as Sip[], bas, bit))
  }, [gun, plasiyer])
  useEffect(() => { void yukle() }, [yukle])
  if (hata) return <div className="m-uyari kirmizi">{hata}</div>
  if (!z) return <p className="m-bos">Hazırlanıyor…</p>
  const tahsilat = kurus(nakit - z.toplam - z.faturali)
  return (
    <>
      <div className="m-kbaslik">Nakit satışlar</div>
      <div className="m-kkutu">
        {z.kalemler.map((k) => <div key={k.ad + k.fiyat} className="m-ksatir m-zsatir"><span><b>{sayi(k.adet)} x {tl(k.fiyat)}</b>{k.ad}</span><b>{tl(kurus(k.adet * k.fiyat))}</b></div>)}
        {z.parcali.map((p) => <div key={p.fis} className="m-ksatir m-zsatir"><span><b>Bir kısmı nakit ödendi</b>{p.urunler}<small>Sipariş {tl(p.tutar)}, nakit kısmı yanda</small></span><b>{tl(p.nakit)}</b></div>)}
        {!z.toplam && <p className="m-bos">Bu gün nakit satış yok.</p>}
        <div className="m-ksatir toplam"><span>Kesilecek fiş toplamı</span><b>{tl(z.toplam)}</b></div>
      </div>
      {(z.faturali > 0 || tahsilat > 0) && <>
        <div className="m-kbaslik">Fişe girmeyen nakit</div>
        <div className="m-kkutu">
          {tahsilat > 0 && <div className="m-ksatir"><span>Tahsilat</span><b>{tl(tahsilat)}</b></div>}
          {z.faturali > 0 && <div className="m-ksatir"><span>Faturalı / irsaliyeli satış</span><b>{tl(z.faturali)}</b></div>}
          <div className="m-ksatir toplam"><span>Toplanan nakit</span><b>{tl(nakit)}</b></div>
        </div>
      </>}
    </>
  )
}
