import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih, tl } from '../lib/format'
import { cariOku, cariYukle, type CariDosya, type CariSonuc } from '../lib/mavaCari'

type Yukleme = { dosya: string; satir: number; musteri: number; son_tarih: string; zaman: string }
const sayi = (n: number) => n.toLocaleString('tr-TR')

// MAVA cari hareketlerini Excel'den yükler; yeniden yüklenince öncekinin yerine geçer
export default function CariAktarim() {
  const [son, setSon] = useState<Yukleme | null>(null)
  const [dosya, setDosya] = useState<File | null>(null)
  const [d, setD] = useState<CariDosya | null>(null)
  const [durum, setDurum] = useState<'' | 'okunuyor' | 'yukleniyor'>('')
  const [n, setN] = useState(0)
  const [hata, setHata] = useState('')
  const [sonuc, setSonuc] = useState<CariSonuc | null>(null)
  const yukle = useCallback(() => { sb.from('mava_yukleme').select('dosya, satir, musteri, son_tarih, zaman').eq('durum', 'aktif').maybeSingle().then(({ data }) => setSon(data as Yukleme | null)) }, [])
  useEffect(yukle, [yukle])
  useEffect(() => {
    if (!durum) return
    const u = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', u)
    return () => removeEventListener('beforeunload', u)
  }, [durum])
  const sec = async (f: File | undefined) => {
    if (!f) return
    setDosya(f); setD(null); setSonuc(null); setHata(''); setN(0); setDurum('okunuyor')
    try { setD(await cariOku(f, setN)) } catch (e) { setHata(hataMetni(e)) }
    setDurum('')
  }
  const basla = async () => {
    if (!d || !dosya) return
    setHata(''); setN(0); setDurum('yukleniyor')
    try { setSonuc(await cariYukle(dosya.name, d, setN)); setD(null); yukle() } catch (e) { hataKaydet(e); setHata(`${hataMetni(e)} Hiçbir bakiye değişmedi.`) }
    setDurum('')
  }
  const satir = (a: string, b: string) => <tr><td>{a}</td><td style={{ textAlign: 'right' }}><b>{b}</b></td></tr>
  return (
    <main className="sayfa" style={{ maxWidth: 760, margin: '0 auto', width: '100%' }}>
      <h1 style={{ fontSize: 20 }}>MAVA Cari Aktarımı</h1>
      <div className="kart">
        <span>MAVA'dan aldığınız <b>Toplu Ekstre</b> Excel dosyasını seçin. Bütün müşterilerin hareketleri ve bakiyeleri programa yazılır.</span>
        {son && <div className="uyari yesil">Yüklü olan: {son.dosya} · {sayi(son.satir)} hareket, {sayi(son.musteri)} müşteri · {tarih(son.son_tarih)} gününe kadar · {tarih(son.zaman)} {saat(son.zaman)}'de yüklendi</div>}
        <label className="alan">EXCEL DOSYASI<input className="giris-kutu" type="file" accept=".xlsx,.gz" disabled={!!durum} onChange={(e) => { void sec(e.target.files?.[0]); e.target.value = '' }} /></label>
        {durum && <div role="status"><b>{durum === 'okunuyor' ? `Dosya okunuyor… ${sayi(n)} hareket` : `Yükleniyor… ${sayi(n)} / ${sayi(d?.satirlar.length ?? 0)}`}</b>
          {durum === 'yukleniyor' && <progress style={{ width: '100%' }} max={d?.satirlar.length ?? 1} value={n} />}<br /><small className="soluk">Bu sayfayı kapatmayın.</small></div>}
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {d && !durum && <>
          <table className="liste"><tbody>
            {satir('Dosya', dosya?.name ?? '')}{satir('Hareket sayısı', sayi(d.satirlar.length))}{satir('Hareketi olan müşteri', sayi(d.musteri))}{satir('Tarih aralığı', `${tarih(d.ilk)} – ${tarih(d.son)}`)}
            {!!d.musteriler?.length && satir('Müşteri listesi', `${sayi(d.yeni ?? 0)} yeni, ${sayi(d.musteriler.length - (d.yeni ?? 0))} değişen`)}{satir(`Borçlu müşteri: ${sayi(d.borclu)}`, tl(d.borc))}{satir(`Alacaklı müşteri: ${sayi(d.alacakli)}`, tl(d.alacak))}
          </tbody></table>
          <small className="soluk">{d.musteriler ? 'Hareketler 31.12.2026 bakiyeleriyle karşılaştırıldı, hepsi tutuyor.' : "Her satırın bakiyesi MAVA'nın yazdığıyla karşılaştırıldı, hepsi tutuyor."}{son ? ' Yükleyince önceki aktarımın yerine geçer.' : ''}</small>
          <button className="dugme ana buyuk" onClick={basla}>Cari Hesaplara Yükle</button>
        </>}
        {sonuc && <div className="uyari yesil"><b>Yüklendi.</b> {sayi(sonuc.satir)} hareket, {sayi(sonuc.musteri)} müşteri. Borçlu {sayi(sonuc.borclu)} müşteri, toplam {tl(sonuc.borc)}. Alacaklı {sayi(sonuc.alacakli)} müşteri, toplam {tl(sonuc.alacak)}.</div>}
      </div>
      <div className="uyari">Bir sipariş hem MAVA'ya hem bu programa yazıldıysa müşterinin borcunda iki kez görünür. Geçiş günü MAVA'dan son dosyayı alıp yeniden yükleyin.</div>
    </main>
  )
}
