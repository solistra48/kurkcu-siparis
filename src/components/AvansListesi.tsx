import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, buyuk, hataMetni, saat, tarih, telefonGoster, tl2 } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { tabloExcel, tabloYazdir } from '../lib/borclu'

// Günün avans müşterileri: Sipariş Al'da "Avans" işaretlenen siparişler + siparişsiz alınan avans tahsilatları. Fatura kesilecekler buradan görülür.
type Kisi = { ad: string | null; soyad: string | null; unvan: string | null; vergi_no: string | null; vergi_dairesi: string | null; telefonlar: { numara: string; ana: boolean }[] }
type Odeme = { id: number; tutar: number; yontem: string; durum: string; avans: boolean; pos: { ad: string } | null }
type Sip = { id: number; fis_no: number; durum: string; odeme_durumu: string; olusturuldu: string; teslim_zamani: string | null; musteri: Kisi | null; plasiyer: { ad: string } | null; satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[]; odemeler: Odeme[] }
type Tah = { id: number; zaman: string; tutar: number; aciklama: string | null; musteri: Kisi | null; plasiyer: { ad: string } | null; pos: { ad: string } | null; siparis: { avans: boolean; fis_no: number } | null }
type Satir = { k: string; zaman: string; fis: string; musteri: string; telefon: string; vergi: string; plasiyer: string; urun: string; tutar: number; avans: number; nakit: number; diger: number; odeme: string; bekliyor: boolean }

const KISI = 'musteri:musteri_id(ad, soyad, unvan, vergi_no, vergi_dairesi, telefonlar:musteri_telefon(numara, ana)), plasiyer:plasiyer_id(ad)'
const YONTEM: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', havale: 'Banka', cek: 'Çek / Senet', indirim: 'İndirim' }
const kurus = (n: number) => Math.round(n * 100) / 100
const kisi = (m: Kisi | null, p: { ad: string } | null) => ({
  musteri: m ? adSoyad(m) : '', telefon: telefonGoster([...(m?.telefonlar ?? [])].sort((a, b) => Number(b.ana) - Number(a.ana))[0]?.numara),
  vergi: [m?.vergi_no, m?.vergi_no && m.vergi_dairesi].filter(Boolean).join(' · '), plasiyer: buyuk(p?.ad),
})

async function avansOku(gun: string): Promise<Satir[]> {
  const bas = `${gun}T00:00:00+03:00`, bit = `${gun}T23:59:59.999+03:00`
  const alan = `id, fis_no, durum, odeme_durumu, olusturuldu, teslim_zamani, ${KISI}, satirlar:siparis_satir(adet, birim_fiyat, urun:urun_id(ad)), odemeler:tahsilat(id, tutar, yontem, durum, avans, pos:pos_id(ad))`
  const [t, b, h] = await Promise.all([
    sb.from('siparis').select(alan).eq('avans', true).eq('durum', 'teslim').gte('teslim_zamani', bas).lte('teslim_zamani', bit).order('teslim_zamani'),
    // Teslim bekleyenler yalnız bugünün listesinde durur
    gun === bugunIst() ? sb.from('siparis').select(alan).eq('avans', true).in('durum', ['yeni', 'yolda']).eq('ileri_bekliyor', false).order('olusturuldu') : { data: [], error: null },
    sb.from('tahsilat').select(`id, zaman, tutar, aciklama, ${KISI}, pos:pos_id(ad), siparis:siparis_id(avans, fis_no)`).eq('avans', true).neq('durum', 'silindi').gte('zaman', bas).lte('zaman', bit).order('zaman'),
  ])
  const e = t.error ?? b.error ?? h.error
  if (e) throw e
  const siparisler = [...(t.data ?? []), ...(b.data ?? [])] as unknown as Sip[]
  const l: Satir[] = siparisler.map((s) => {
    const o = s.odemeler.filter((x) => x.durum !== 'silindi'), bekliyor = s.durum !== 'teslim'
    const topla = (f: (x: Odeme) => boolean) => kurus(o.filter(f).reduce((a, x) => a + Number(x.tutar), 0))
    return { k: `s${s.id}`, zaman: s.teslim_zamani ?? s.olusturuldu, fis: String(s.fis_no), ...kisi(s.musteri, s.plasiyer), bekliyor,
      urun: s.satirlar.map((x) => `${Number(x.adet)} × ${x.urun?.ad ?? ''}`).join(', '), tutar: kurus(s.satirlar.reduce((a, x) => a + Number(x.adet) * Number(x.birim_fiyat), 0)),
      avans: topla((x) => x.avans), nakit: topla((x) => x.yontem === 'nakit'), diger: topla((x) => !x.avans && x.yontem !== 'nakit'),
      odeme: bekliyor ? 'Teslim bekliyor' : o.length ? o.map((x) => `${x.avans ? 'Avans' : YONTEM[x.yontem] ?? x.yontem}${x.pos ? ` · ${x.pos.ad}` : ''}${o.length > 1 ? ` ${tl2(x.tutar)}` : ''}`).join(' + ') : s.odeme_durumu === 'cari' ? 'Cari (ödeme alınmadı)' : 'Ödeme yok' }
  })
  for (const x of (h.data ?? []) as unknown as Tah[]) if (!x.siparis?.avans) l.push({ k: `t${x.id}`, zaman: x.zaman, fis: x.siparis ? String(x.siparis.fis_no) : '', ...kisi(x.musteri, x.plasiyer), bekliyor: false,
    urun: x.siparis ? '' : 'Siparişsiz tahsilat', tutar: Number(x.tutar), avans: Number(x.tutar), nakit: 0, diger: 0, odeme: `Avans${x.pos ? ` · ${x.pos.ad}` : ''}` })
  return l.sort((a, z) => Number(a.bekliyor) - Number(z.bekliyor) || +new Date(a.zaman) - +new Date(z.zaman))
}

// Günlük Kasa'daki düğme; sayı seçili günün avans müşterileridir
export default function AvansListesi({ gun, tetik }: { gun: string; tetik: unknown }) {
  const [l, setL] = useState<Satir[] | null>(null)
  const [hata, setHata] = useState('')
  const [acik, setAcik] = useState(false)
  const yukle = useCallback(async (iptal: () => boolean = () => false) => {
    if (!gun) return
    try { const v = await avansOku(gun); if (!iptal()) { setL(v); setHata('') } } catch (e) { if (!iptal()) { hataKaydet(e); setHata(hataMetni(e)) } }
  }, [gun])
  useEffect(() => { let bitti = false; setL(null); void yukle(() => bitti); return () => { bitti = true } }, [yukle, tetik])
  useEffect(() => { if (!acik) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setAcik(false) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [acik])
  const satirlar = l ?? [], topla = (k: 'avans' | 'nakit' | 'diger' | 'tutar', f: (x: Satir) => boolean = () => true) => kurus(satirlar.filter(f).reduce((t, x) => t + x[k], 0))
  const avans = topla('avans'), nakit = topla('nakit'), bekleyen = satirlar.filter((x) => x.bekliyor).length
  const disa = async (excel: boolean) => {
    const kolon = ['MÜŞTERİ', 'TELEFON', 'VERGİ / TC NO', 'FİŞ NO', 'SAAT', 'PLASİYER', 'ÜRÜNLER', 'ÖDEME', 'TUTAR'], baslik = `Avans Listesi · ${tarih(gun)}`
    const satir = (x: Satir) => [x.musteri, x.telefon, x.vergi, x.fis, saat(x.zaman), x.plasiyer, x.urun, x.odeme]
    try {
      if (excel) await tabloExcel(`avans-listesi-${gun}`, baslik, kolon, [...satirlar.map((x) => [...satir(x), x.tutar]), ['TOPLAM', '', '', '', '', '', '', '', topla('tutar')]])
      else tabloYazdir(baslik, kolon, satirlar.map((x) => [...satir(x), tl2(x.tutar)]), ['TOPLAM', '', '', '', '', '', '', `Avans ${tl2(avans)} · Nakit ${tl2(nakit)}`, tl2(topla('tutar'))], [8])
    } catch (e) { hataKaydet(e); setHata(hataMetni(e)) }
  }
  return <>
    <button className={`k-btn ${satirlar.length ? 'turuncu' : 'beyaz'}`} style={{ height: 33 }} disabled={!gun} onClick={() => { setAcik(true); void yukle() }}>Avans Listesi{satirlar.length ? ` (${satirlar.length})` : ''}</button>
    {acik && <div className="pencere-arka" onClick={() => setAcik(false)}>
      <div className="pencere hesap-al av-pencere" role="dialog" aria-modal="true" aria-label="Avans listesi" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}><h2 style={{ margin: '0 auto 0 0', fontSize: 20 }}>Avans Listesi · {tarih(gun)}</h2>
          <button className="k-btn beyaz" onClick={() => void yukle()}>Yenile</button><button className="k-btn beyaz" disabled={!satirlar.length} onClick={() => void disa(false)}>Yazdır</button><button className="k-btn yesil" disabled={!satirlar.length} onClick={() => void disa(true)}>Excel</button></div>
        {hata && <div className="k-mesaj hata" style={{ margin: 0 }} role="alert">{hata}</div>}
        {!l ? !hata && <p>Yükleniyor…</p> : !satirlar.length ? <p style={{ fontSize: 16 }}>Bu gün avans işaretli müşteri yok.</p> : <>
          <div className="av-ozet"><span>Kayıt <b>{satirlar.length}</b></span><span>Avans çekilen <b>{tl2(avans)}</b></span><span>Nakit alınan <b>{tl2(nakit)}</b></span>{topla('diger') > 0 && <span>Diğer <b>{tl2(topla('diger'))}</b></span>}{bekleyen > 0 && <span className="bekler">Teslim bekleyen <b>{bekleyen}</b></span>}</div>
          <div style={{ overflowX: 'auto' }}><table className="k-tablo sol av-tablo">
            <thead><tr><th>MÜŞTERİ</th><th>VERGİ / TC NO</th><th>FİŞ NO</th><th>SAAT</th><th>PLASİYER</th><th>ÜRÜNLER</th><th>ÖDEME</th><th>TUTAR</th></tr></thead>
            <tbody>{satirlar.map((x) => <tr key={x.k} className={x.bekliyor ? 'bekler' : undefined}>
              <td><b>{x.musteri}</b><small>{x.telefon}</small></td><td>{x.vergi || <span className="av-yok">Kayıtlı değil</span>}</td><td>{x.fis}</td><td>{saat(x.zaman)}</td><td>{x.plasiyer || 'ATANMAMIŞ'}</td><td>{x.urun}</td>
              <td>{x.nakit > 0 ? <b className="av-nakit">{x.odeme}</b> : x.odeme}</td><td><b>{tl2(x.tutar)}</b></td></tr>)}</tbody>
          </table></div>
        </>}
        <div className="ho-alt"><button className="dugme" onClick={() => setAcik(false)}>Kapat</button></div>
      </div>
    </div>}
  </>
}
