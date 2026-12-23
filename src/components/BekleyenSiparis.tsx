import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sb, hataKaydet } from '../lib/supabase'
import { siparisIzle } from '../lib/canli'
import { tl, saat, tarih, dakikaGecti, hataMetni } from '../lib/format'
import { SECIM, type Ham, type Plasiyer as DPlasiyer } from '../lib/siparisDuzen'
import SiparisDuzenle from './SiparisDuzenle'
import Tel from './Tel'

type Detay = {
  id: number; fis_no: number; durum: string; olusturuldu: string; ileri_tarih: string | null; notlar: string | null; urunler: string | null; tutar: number
  odeme_durumu: string; odeme_yontemi: string | null; avans: boolean; plasiyer_id: number | null; musteri: string; adres: string | null; semt: string | null; telefon: string | null; arayan_numara: string | null; tip: string
}
type Plasiyer = { ad: string; telefon: string | null }
type Veri = { d: Detay; pl: Plasiyer | null; aramalar: string[]; bekleyen: number; sira: number; kontrol: Date }

const TEKRAR_DK = 2 // aynı sipariş için bu süre içinde ikinci bildirim gitmez (siparis_tekrar_aradi)
const YONTEM: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', havale: 'Banka' }
const odemeAd = (o: string) => (o === 'cari' ? 'Cari' : o === 'tahsil_edildi' ? 'Ödendi' : 'Tahsil edilecek')
// İleri tarihli sipariş, zamanı gelince sıraya girer
const baslangic = (d: { olusturuldu: string; ileri_tarih: string | null }) => (d.ileri_tarih && new Date(d.ileri_tarih) > new Date(d.olusturuldu) ? d.ileri_tarih : d.olusturuldu)
const sure = (dk: number) => [dk >= 1440 && `${Math.floor(dk / 1440)} gün`, dk >= 60 && `${Math.floor((dk % 1440) / 60)} saat`, `${dk % 60} dk`].filter(Boolean).join(' ')

// Müşteri tekrar aradığında: bekleyen siparişi ne zaman alınmış, kim götürüyor, plasiyerin kaçıncı sırasında
// degisti verilirse (yalnız merkez ekranı) sipariş buradan düzeltilir ve iptal edilir; plasiyer telefonunda bu düğmeler çıkmaz
export function BekleyenSiparisler({ idler, arayan, degisti }: { idler: number[]; arayan?: string | null; degisti?: () => void }) {
  return <>{idler.map((id) => <Panel key={id} id={id} arayan={arayan} degisti={degisti} />)}</>
}

function Panel({ id, arayan, degisti }: { id: number; arayan?: string | null; degisti?: () => void }) {
  const [v, setV] = useState<Veri | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [bildirildi, setBildirildi] = useState<string | null>(null)
  const [kapali, setKapali] = useState(false)
  const [duzen, setDuzen] = useState<{ x: Ham; plasiyerler: DPlasiyer[] } | null>(null)
  const [, setTik] = useState(0)
  useEffect(() => { const t = setInterval(() => setTik((x) => x + 1), 30_000); return () => clearInterval(t) }, [])

  // true: hâlâ bekliyor, false: teslim ya da iptal edilmiş, null: bilgi alınamadı
  const yukle = useCallback(async (): Promise<boolean | null> => {
    const [s, u] = await Promise.all([
      sb.from('plasiyer_siparisleri').select('id, fis_no, durum, olusturuldu, ileri_tarih, notlar, urunler, tutar, odeme_durumu, odeme_yontemi, avans, plasiyer_id, musteri, adres, semt, telefon, arayan_numara, tip').eq('id', id).in('durum', ['yeni']).maybeSingle(),
      sb.from('siparis_uyari').select('zaman').eq('siparis_id', id).order('zaman'),
    ])
    if (s.error || u.error) { hataKaydet(s.error ?? u.error); setHata(hataMetni(s.error ?? u.error)); return null }
    const d = s.data as Detay | null
    if (!d) { setHata(''); setV(null); return false } // teslim ya da iptal edildi
    let pl: Plasiyer | null = null, bekleyen = 0, sira = 0
    if (d.plasiyer_id) {
      const [p, l] = await Promise.all([
        sb.from('plasiyer').select('ad, telefon').eq('id', d.plasiyer_id).maybeSingle(),
        sb.from('plasiyer_siparisleri').select('id, olusturuldu, ileri_tarih').eq('plasiyer_id', d.plasiyer_id).in('durum', ['yeni']),
      ])
      if (p.error || l.error) { hataKaydet(p.error ?? l.error); setHata(hataMetni(p.error ?? l.error)); return null }
      pl = p.data as Plasiyer | null
      const liste = (l.data ?? []) as { id: number; olusturuldu: string; ileri_tarih: string | null }[]
      liste.sort((a, b) => +new Date(baslangic(a)) - +new Date(baslangic(b)) || a.id - b.id)
      bekleyen = liste.length; sira = liste.findIndex((x) => x.id === id) + 1
    }
    setHata(''); setV({ d, pl, aramalar: (u.data ?? []).map((x) => x.zaman as string), bekleyen, sira, kontrol: new Date() })
    return true
  }, [id])
  // Canlı bağlantı kopsa da sipariş kısa aralıklarla yoklanır: teslim edilince kutu kendiliğinden kalkar
  useEffect(() => {
    void yukle()
    return siparisIzle({ ilgili: (o) => o.id === id, yenile: () => void yukle() })
  }, [id, yukle])

  const tekrarAradi = async () => {
    setBekle(true); setHata('')
    const { error } = await sb.rpc('siparis_tekrar_aradi', { p_siparis: id, p_arayan: arayan ?? null })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setBildirildi(new Date().toISOString()); yukle()
  }

  // Elle kontrol: sonucu düğmede yazar; sipariş kapanmışsa ne olduğunu gösterip kutuyu kaldırır
  const [kontrol, setKontrol] = useState<'' | 'bakiliyor' | 'bekliyor'>('')
  const [kapanis, setKapanis] = useState('')
  useEffect(() => { if (kontrol !== 'bekliyor') return; const t = setTimeout(() => setKontrol(''), 4000); return () => clearTimeout(t) }, [kontrol])
  const degistiSon = useRef(degisti); degistiSon.current = degisti
  useEffect(() => { if (!kapanis) return; const t = setTimeout(() => { setKapanis(''); degistiSon.current?.() }, 5000); return () => clearTimeout(t) }, [kapanis])
  const kontrolEt = async () => {
    setKontrol('bakiliyor')
    const bekliyor = await yukle()
    setKontrol(bekliyor ? 'bekliyor' : '')
    if (bekliyor !== false) return
    const { data } = await sb.from('siparis').select('durum, teslim_zamani').eq('id', id).maybeSingle()
    setKapanis(data?.durum === 'teslim' ? `Sipariş teslim edilmiş${data.teslim_zamani ? ` · ${saat(data.teslim_zamani)}` : ''}` : data?.durum === 'iptal' ? 'Sipariş iptal edilmiş' : 'Sipariş artık beklemiyor')
  }
  const kapandi = () => { alert('Bu sipariş az önce teslim ya da iptal edilmiş, değişmedi.'); yukle(); degisti?.() }
  const duzeltAc = async () => {
    setBekle(true); setHata('')
    const [s, p] = await Promise.all([
      sb.from('siparis').select(SECIM).eq('id', id).eq('durum', 'yeni').maybeSingle(),
      sb.from('plasiyer').select('id, ad, depo:kendi_depo(id)').eq('aktif', true).neq('tur', 'tahsilatci').order('ad'),
    ])
    setBekle(false)
    if (s.error || p.error) { hataKaydet(s.error ?? p.error); setHata(hataMetni(s.error ?? p.error)); return }
    if (!s.data) return kapandi()
    setDuzen({ x: s.data as unknown as Ham, plasiyerler: (p.data ?? []) as DPlasiyer[] })
  }
  const iptalEt = async () => {
    if (!v || !confirm(`${v.d.musteri} ${v.d.tip === 'ariza' ? 'arıza kaydı' : 'siparişi'} (fiş ${v.d.fis_no}) iptal edilsin mi?${v.d.urunler ? `\n\n${v.d.urunler} · ${tl(v.d.tutar)}` : ''}`)) return
    setBekle(true); setHata('')
    const { data, error } = await sb.from('siparis').update({ durum: 'iptal' }).eq('id', id).eq('durum', 'yeni').select('id') // o arada teslim edilen iptal olmaz
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    if (!data?.length) return kapandi()
    setV(null); degisti?.()
  }

  if (kapali) return null
  if (kapanis) return <div className="arayan-siparis kapandi" role="status"><b>✓ {kapanis}</b></div>
  if (!v) return hata ? <div className="arayan-siparis"><b>Bekleyen sipariş bilgisi alınamadı: {hata}</b><button className="as-dugme" onClick={() => void yukle()}>Tekrar dene</button></div> : null
  const { d, pl, aramalar } = v
  const dk = dakikaGecti(baslangic(d))
  const bugun = new Date(d.olusturuldu).toDateString() === new Date().toDateString()
  // Bildirim az önce gittiyse (bu ekrandan ya da başka bilgisayardan) düğme iki dakika bekler
  const son = [bildirildi, aramalar[aramalar.length - 1]].filter((x): x is string => !!x).sort().pop()
  const yeniGitti = !!son && Date.now() - new Date(son).getTime() < TEKRAR_DK * 60_000
  const numara = arayan ?? d.arayan_numara ?? d.telefon
  return (
    <section className="arayan-siparis" aria-label="Arayanın siparişi">
      <div className="as-ust">
        <div><b>{d.tip === 'ariza' ? 'Arayanın arıza kaydı' : 'Arayanın siparişi'}</b><small>Adres: {[d.adres, d.semt].filter(Boolean).join(' · ') || 'yazılmamış'}</small></div>
        <span><Tel no={numara} /></span>
        <button className="as-kapat" onClick={() => setKapali(true)} aria-label="Paneli kapat" title="Paneli kapat">✕</button>
      </div>
      <div className="as-govde">
        <div className="as-kim">
          <b>{d.musteri}</b>
          <span>Plasiyer: {pl ? pl.ad.toLocaleUpperCase('tr-TR') : 'ATANMAMIŞ'}{pl?.telefon && <> · <Tel no={pl.telefon} /></>}</span>
          <small>Fiş: {d.fis_no} · {tarih(d.olusturuldu)} {saat(d.olusturuldu)}{d.semt ? ` · ${d.semt}` : ''}</small>
          {d.ileri_tarih && <small>İleri tarihli: {tarih(d.ileri_tarih)} {saat(d.ileri_tarih)}</small>}
        </div>
        <div className="as-durum">
          <strong>{d.tip === 'ariza' ? 'Kayıt' : 'Sipariş'} {sure(dk)} önce alınmış</strong>
          {pl && <div><span>Plasiyerin {v.bekleyen} bekleyen siparişi var.</span><b>Müşteri saat sırasına göre {v.sira}. sırada.</b></div>}
          {d.tip !== 'ariza' && <span>{d.urunler} · {tl(d.tutar)} · {odemeAd(d.odeme_durumu)}{d.odeme_durumu !== 'cari' && d.avans ? ' (Avans)' : d.odeme_durumu !== 'cari' && d.odeme_yontemi ? ` (${YONTEM[d.odeme_yontemi] ?? d.odeme_yontemi})` : ''}</span>}
          {d.notlar && <span>Not: {d.notlar}</span>}
          {aramalar.length > 0 && <span>Tekrar aradı: {aramalar.map((z) => (bugun ? saat(z) : `${tarih(z)} ${saat(z)}`)).join(', ')}{aramalar.length > 1 ? ` (${aramalar.length} kez)` : ''}</span>}
        </div>
      </div>
      {hata && <b>{hata}</b>}
      <div className="as-dugmeler">
        <button className="as-dugme" disabled={kontrol === 'bakiliyor'} onClick={kontrolEt}>{kontrol === 'bakiliyor' ? 'Kontrol ediliyor…' : kontrol === 'bekliyor' ? '✓ Bakıldı, daha teslim edilmedi' : 'Tekrar kontrol et'}</button>
        {degisti && <button className="as-dugme duzelt" disabled={bekle} onClick={duzeltAc}>{d.tip === 'ariza' ? 'Kaydı düzelt' : 'Siparişi düzelt'}</button>}
        <button className="as-dugme ana" disabled={bekle || yeniGitti || !pl} onClick={tekrarAradi}>{!pl ? 'Plasiyer atanmamış' : bekle ? 'Gönderiliyor…' : yeniGitti ? `✓ Plasiyere bildirildi · ${saat(son!)}` : '📞 Tekrar aradı, plasiyere bildir'}</button>
        {degisti && <button className="as-dugme iptal" disabled={bekle} onClick={iptalEt}>{d.tip === 'ariza' ? 'Kaydı iptal et' : 'Sipariş iptal'}</button>}
      </div>
      <small>Sıra, alınma saatine göredir; teslimat rotası değişebilir. Son kontrol: {v.kontrol.toLocaleTimeString('tr-TR')}</small>
      {duzen && createPortal(<SiparisDuzenle x={duzen.x} plasiyerler={duzen.plasiyerler} kapat={() => setDuzen(null)} kaydedildi={() => { setDuzen(null); yukle(); degisti?.() }} />, document.body)}
    </section>
  )
}
