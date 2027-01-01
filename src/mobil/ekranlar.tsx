import { yolTarifi, teyitEden } from '../lib/yolTarifi'
import { AVANS_NOTU, avansTopla, gunAvansi } from '../lib/avans'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { siparisIzle } from '../lib/canli'
import { sb, hataKaydet } from '../lib/supabase'
import { aramaMetni, tl, saat, tarih, beklemeBasi, sureYaz, dakikaGecti, bekleRengi, hataMetni, telefonGoster, adSoyad } from '../lib/format'
import { siparisUyarilari, useUyariSesi, GECIKME_DK } from '../lib/bildirim'
import { PUSH_VAR } from '../lib/push' // "tekrar aradı" telefonda anlık bildirimle gelir, iki kez çıkmasın
import { useSiparis, urunKisa, type Sonuc } from '../lib/useSiparis'
import OdemeEkrani, { BakiyeSatiri } from './OdemeEkrani'
import { TahsilatPencere } from '../pages/Kasa'
import { useTaslak } from '../lib/useTaslak'
import { MAVA_YIL, satirTutar, cariDagit, type ESatir } from '../lib/ekstre'
import { gonder, sonHali, sonHaliYaz, useIsler } from '../lib/gonder'
import { oku, sil, yaz } from '../lib/depoKuyruk'
import { BekleyenSiparisler } from '../components/BekleyenSiparis'
import { Ikon } from './ikonlar'
import ZRaporu from './ZRaporu'
import { EmanetBirak, EmanetUyari, emanetYaz, useEmanetler } from '../components/Emanet'
import Masraflarim from '../components/Masraflarim'
import { ARIZA_RENK } from '../components/ArizaPencere'
import { talepleriGetir, TALEP_DURUM, type Talep } from '../lib/talep'

type PS = {
  id: number; fis_no: number; durum: string; odeme_durumu: string; olusturuldu: string; teslim_zamani: string | null
  ileri_tarih: string | null; notlar: string | null; plasiyer_id: number | null; musteri_id: number; musteri: string; cari_verilir: boolean
  adres_id: number | null; adres: string | null; tarif: string | null; apartman: string | null; dis_kapi: string | null; ic_kapi: string | null
  enlem: number | null; boylam: number | null; konum_arama?: string | null; konum_kaynak?: string | null; konum_tarihi?: string | null; konum_eden?: string | null; semt: string | null; mahalle: string | null; telefon: string | null
  urunler: string | null; tutar: number; odeme_yontemi: string | null; avans?: boolean; tekrar_arama: number; son_arama: string | null
  tip: string; cozum: string | null; arayan_numara: string | null; odemeler?: string | null
}
// Müşteri dükkanı hangi numaradan aradıysa o; elle girilen siparişte kayıtlı numarası
const aranacak = (s: PS) => s.arayan_numara ?? s.telefon
const gunIst = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const odemeAd = (s: PS) => (s.odeme_durumu === 'cari' ? 'Cari' : s.odeme_durumu === 'tahsil_edildi' && s.avans && s.odeme_yontemi === 'kart' && !s.odemeler ? 'Avans (kart)' : s.odeme_durumu === 'tahsil_edildi' ? s.odemeler ?? (s.odeme_yontemi === 'kart' ? 'Kart' : s.odeme_yontemi === 'havale' ? 'Banka' : 'Nakit') : !s.cari_verilir ? 'Peşin al' : 'Tahsil edilecek')

function usePlasiyerSiparisleri(plasiyer: number | null, teslim: boolean) {
  const [liste, setListe] = useState<PS[] | null>(null)
  const eldeki = useRef(liste)
  useEffect(() => { eldeki.current = liste }, [liste])
  const [hata, setHata] = useState('')
  const { isler } = useIsler()
  const yukle = useCallback(async () => {
    let q = sb.from('plasiyer_siparisleri').select('*')
    q = teslim ? q.eq('durum', 'teslim').order('teslim_zamani', { ascending: false }) : q.in('durum', ['yeni']).order('olusturuldu')
    if (plasiyer) q = q.eq('plasiyer_id', plasiyer)
    const { data, error } = await q
    if (error) { hataKaydet(error); setHata(hataMetni(error)); if (!teslim) setListe((l) => l ?? sonHali<PS[]>(`siparis:${plasiyer ?? 0}`)); return }
    setHata(''); setListe((data ?? []) as PS[]); if (!teslim) sonHaliYaz(`siparis:${plasiyer ?? 0}`, data ?? [])
  }, [plasiyer, teslim])
  useEffect(() => {
    yukle()
    // Başka plasiyerin siparişi bu telefonda listeyi yenilemez; listedeki sipariş başkasına verilirse yeniler
    const birak = siparisIzle({ ilgili: (o) => !plasiyer || o.plasiyer === plasiyer || !!eldeki.current?.some((x) => x.id === o.id), yenile: () => void yukle() })
    addEventListener('is-gitti', yukle)
    return () => { birak(); removeEventListener('is-gitti', yukle) }
  }, [yukle, teslim, plasiyer])
  // Teslimi telefonda bekleyen sipariş listede ikinci kez çıkmaz
  const gidecek = new Set(isler.map((x) => Number(x.p.siparis_id)))
  return { liste: teslim || !gidecek.size ? liste : liste?.filter((s) => !gidecek.has(s.id)) ?? null, hata, yukle }
}

// ---------- Gelen Siparişler ----------
export function GelenSiparisler({ plasiyer }: { plasiyer: number | null }) {
  const { liste, hata, yukle } = usePlasiyerSiparisleri(plasiyer, false)
  const [seciliId, setSeciliId] = useState<number | null>(null)
  const [detay, setDetay] = useState<PS | null>(null)
  const [teslimEt, setTeslimEt] = useState<PS | null>(null)
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  const [mesaj, setMesaj] = useState('')
  const [tik, setTik] = useState(0)
  useEffect(() => {
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => { if (data) sonHaliYaz('pos', data); setPoslar(data ?? sonHali('pos') ?? []) })
    const t = setInterval(() => setTik((x) => x + 1), 30000); return () => clearInterval(t)
  }, [])
  const uyarilar = useMemo(() => (liste ? siparisUyarilari(liste).filter((u) => !(PUSH_VAR && u.anahtar.startsWith('ara-'))) : null), [liste, tik]) // eslint-disable-line react-hooks/exhaustive-deps
  useUyariSesi(uyarilar)
  const emanetler = useEmanetler((liste ?? []).map((s) => s.musteri_id))
  // Siparişe dokununca seçilir, alttaki üç tuş seçili siparişe uygulanır. Tek sipariş varsa kendiliğinden seçilidir.
  const secili = liste?.find((s) => s.id === seciliId) ?? (liste?.length === 1 ? liste[0] : null)
  const dokun = (s: PS) => (secili?.id === s.id && seciliId != null ? setDetay(s) : setSeciliId(s.id))

  return (
    <>
      {hata && <div className="m-uyari kirmizi">{hata}</div>}
      {mesaj && <div className="m-uyari yesil" onClick={() => setMesaj('')}>{mesaj}</div>}
      {liste && liste.length === 0 && <p className="m-bos">Bekleyen sipariş yok.</p>}
      <div className="m-liste">
        {liste?.map((s) => {
          const dk = dakikaGecti(beklemeBasi(s))
          if (s.tip === 'ariza') return (
            <button key={s.id} className={`m-satir ${secili?.id === s.id ? 'secili' : ''}`} aria-pressed={secili?.id === s.id} style={{ borderLeftColor: ARIZA_RENK, background: '#F5F0FF' }} onClick={() => dokun(s)}>
              <div className="m-satir-ust"><b>{s.musteri}</b><span style={{ color: bekleRengi(dk) }}>{sureYaz(dk)}</span></div>
              <div className="m-etiketler"><span className="m-etiket" style={{ background: ARIZA_RENK, color: '#fff' }}>⚠ ARIZA KAYDI</span></div>
              <div className="m-liste-adres">📍 {[s.semt, s.adres, s.apartman, s.dis_kapi && `No ${s.dis_kapi}`].filter(Boolean).join(' · ') || 'Adres yazılmamış'}</div>
              {aranacak(s) && <div className="m-soluk">📞 {telefonGoster(aranacak(s))}{s.arayan_numara ? ' · bu numaradan aradı' : ''}</div>}
              <div style={{ whiteSpace: 'pre-wrap' }}>{s.notlar}</div>
            </button>
          )
          return (
            <button key={s.id} className={`m-satir ${secili?.id === s.id ? 'secili' : ''}`} aria-pressed={secili?.id === s.id} style={{ borderLeftColor: bekleRengi(dk) }} onClick={() => dokun(s)}>
              <div className="m-satir-ust"><b>{s.musteri}</b><span style={{ color: bekleRengi(dk) }}>{sureYaz(dk)}</span></div>
              <div className="m-liste-adres">📍 {[s.semt, s.adres, s.apartman, s.dis_kapi && `No ${s.dis_kapi}`].filter(Boolean).join(' · ') || 'Adres yazılmamış'}</div>
              {aranacak(s) && <div className="m-soluk">📞 {telefonGoster(aranacak(s))}{s.arayan_numara ? ' · bu numaradan aradı' : ''}</div>}
              <div className="m-satir-ust"><span>{s.urunler}</span><b>{tl(s.tutar)}</b></div>
              {emanetler[s.musteri_id] && <div><span className="emanet-etiket">⚠ Emanet al: {emanetYaz(emanetler[s.musteri_id])}</span></div>}
              {s.avans && <div className="m-uyari m-dikkat m-avans">⚠ {AVANS_NOTU}</div>}
              {(!!s.tekrar_arama || dk >= GECIKME_DK) && (
                <div className="m-etiketler">
                  {!!s.tekrar_arama && <span className="m-etiket kirmizi">Tekrar aradı {saat(s.son_arama)}</span>}
                  {dk >= GECIKME_DK && <span className="m-etiket kirmizi">{GECIKME_DK} dk geçti</span>}
                </div>
              )}
            </button>
          )
        })}
      </div>
      {!!liste?.length && (
        <nav className="m-uc" aria-label="Seçili sipariş">
          {!secili && <span className="m-uc-ipucu">Önce bir siparişe dokunun</span>}
          <button disabled={!secili} onClick={() => setDetay(secili)}><span><Ikon ad="belge" /></span>Detay</button>
          <button disabled={!secili} onClick={() => (secili!.tip === 'ariza' ? setDetay(secili) : setTeslimEt(secili))}><span><Ikon ad={secili?.tip === 'ariza' ? 'tik' : 'cuzdan'} /></span>{secili?.tip === 'ariza' ? 'Giderildi' : 'Ödeme · Teslim'}</button>
          {secili && aranacak(secili) ? <a href={`tel:${aranacak(secili)}`}><span><Ikon ad="tel" /></span>Ara<small>{telefonGoster(aranacak(secili))}</small></a> : <button disabled><span><Ikon ad="tel" /></span>{secili ? 'Telefon yok' : 'Ara'}</button>}
        </nav>
      )}
      {detay && detay.tip === 'ariza' && <ArizaDetay s={detay} kapat={() => setDetay(null)} mesaj={(m) => { setMesaj(m); yukle() }} />}
      {detay && detay.tip !== 'ariza' && <SiparisDetay s={detay} kapat={() => setDetay(null)} teslim={() => { setTeslimEt(detay); setDetay(null) }} mesaj={(m) => { setMesaj(m); yukle() }} />}
      {teslimEt && <OdemeEkrani s={teslimEt} poslar={poslar} kapat={() => setTeslimEt(null)} bitti={(b) => { setMesaj(b ? `${teslimEt.musteri} teslimi telefona kaydedildi, internet gelince gidecek.` : `${teslimEt.musteri} teslim edildi.`); setTeslimEt(null); yukle() }} />}
    </>
  )
}

function AraDugmeleri({ s }: { s: PS }) {
  const dugme = (no: string, ad: string) => <a className="m-dugme" href={`tel:${no}`}><Ikon ad="tel" />{ad}<small>{telefonGoster(no)}</small></a>
  return <>
    {s.arayan_numara && dugme(s.arayan_numara, 'Arayan numara')}
    {s.telefon && s.telefon !== s.arayan_numara && dugme(s.telefon, s.arayan_numara ? 'Kayıtlı numara' : 'Ara')}
  </>
}

function AdresKutusu({ s }: { s: PS }) {
  const bolge = [s.semt, s.mahalle].filter(Boolean).join(' / ')
  const kapi = [s.apartman, s.dis_kapi && `No ${s.dis_kapi}`, s.ic_kapi && `Daire ${s.ic_kapi}`].filter(Boolean).join(' · ')
  return (
    <div className="m-adres">
      <small>ADRES{bolge ? ` · ${bolge}` : ''}</small>
      <b>{s.adres || kapi || 'Adres yazılmamış, müşteriyi arayın'}</b>
      {s.adres && kapi && <span>{kapi}</span>}
      {s.tarif && <span>Tarif: {s.tarif}</span>}
      {teyitEden(s) && <span className="m-teyit">✓ Konumu teyit eden: <strong>{teyitEden(s)}</strong></span>}
    </div>
  )
}

const BELGE: Record<string, string> = { belgesiz: 'Belgesiz', yazarkasa: 'Yazar kasa', irsaliye: 'İrsaliye', fatura: 'Fatura' }
const ODEME_YONTEMI: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi kartı', havale: 'Banka' }
type Ek = { belge_tipi: string; alan: string; satirlar: { id: number; adet: number; birim_fiyat: number; urun: { ad: string } | null }[] }

function SiparisDetay({ s, kapat, teslim, mesaj }: { s: PS; kapat: () => void; teslim: () => void; mesaj: (m: string) => void }) {
  const [ek, setEk] = useState<Ek | null>(null)
  const [bakiye, setBakiye] = useState<number | null>(null)
  const emanet = useEmanetler([s.musteri_id])[s.musteri_id]
  const [hata, setHata] = useState('')
  useEffect(() => {
    let iptal = false
    void (async () => {
      const { data, error } = await sb.from('siparis').select('belge_tipi, alan_kullanici, satirlar:siparis_satir(id, adet, birim_fiyat, urun:urun_id(ad))').eq('id', s.id).single()
      if (iptal) return
      if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
      const d = data as unknown as Omit<Ek, 'alan'> & { alan_kullanici: string | null }
      const k = d.alan_kullanici ? await sb.from('personel').select('ad').eq('user_id', d.alan_kullanici).maybeSingle() : null
      if (!iptal) setEk({ belge_tipi: d.belge_tipi, satirlar: d.satirlar, alan: k?.data?.ad ?? '' })
    })()
    sb.rpc('plasiyer_bakiye', { p_musteri: s.musteri_id }).then(({ data, error }) => { if (!iptal && !error && data != null) setBakiye(Number(data)) })
    return () => { iptal = true }
  }, [s.id, s.musteri_id])
  const bilgiler: [string, string][] = [
    ['Durum', 'Bekliyor'],
    ['Tarih', `${tarih(s.olusturuldu)} ${saat(s.olusturuldu)}`],
    ...(s.ileri_tarih ? [['İleri tarih', `${tarih(s.ileri_tarih)} ${saat(s.ileri_tarih)}`] as [string, string]] : []),
    ['Ödeme durumu', odemeAd(s)],
    ['Ödeme yöntemi', s.avans ? 'Avans' : s.odeme_yontemi ? ODEME_YONTEMI[s.odeme_yontemi] ?? s.odeme_yontemi : 'Seçilmedi'],
    ['Veresiye', s.cari_verilir ? 'Verilir' : 'Verilmez, peşin al'],
    ...(ek ? [['Belge', BELGE[ek.belge_tipi] ?? ek.belge_tipi] as [string, string], ['Sipariş alan', ek.alan || '—'] as [string, string]] : []),
  ]
  const konumKaydet = () => {
    if (!s.adres_id || !navigator.geolocation) return mesaj('Bu cihaz konum vermiyor.')
    if (!confirm(`${s.enlem || s.konum_arama ? 'Bu adresin kayıtlı bir konumu var, yerine şimdi bulunduğunuz yer yazılacak.\n\n' : ''}Bu adresin konumundan emin misiniz? Kaydetmek istiyor musunuz?`)) return
    navigator.geolocation.getCurrentPosition(async (p) => {
      const { error } = await sb.rpc('adres_konum_kaydet', { p_adres: s.adres_id, p_enlem: p.coords.latitude, p_boylam: p.coords.longitude })
      if (error) { hataKaydet(error); mesaj(hataMetni(error)) } else mesaj(`${s.musteri} adresinin konumu kaydedildi.`)
      kapat()
    }, () => mesaj('Konum alınamadı. Telefonda konum iznini açın.'), { enableHighAccuracy: true, timeout: 15000 })
  }
  return (
    <div className="m-perde" onClick={kapat}>
      <div className="m-kart-alt" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Sipariş">
        <div className="m-satir-ust"><b style={{ fontSize: 18 }}>{s.musteri}</b><span className="m-soluk">fiş {s.fis_no} · {saat(s.olusturuldu)}</span></div>
        <EmanetUyari l={emanet} ad={s.musteri} mobil />
        {s.avans && <div className="m-uyari m-dikkat" role="alert">⚠ {AVANS_NOTU}</div>}
        <AdresKutusu s={s} />
        {ek ? (
          <table className="m-urun-tablo">
            <thead><tr><th>Ürün</th><th>Adet</th><th>Fiyat</th><th>Tutar</th></tr></thead>
            <tbody>{ek.satirlar.map((x) => <tr key={x.id}><td>{x.urun?.ad}</td><td>{Number(x.adet)}</td><td>{tl(x.birim_fiyat)}</td><td>{tl(Number(x.adet) * Number(x.birim_fiyat))}</td></tr>)}</tbody>
            <tfoot><tr><td colSpan={3}>Toplam</td><td>{tl(s.tutar)}</td></tr></tfoot>
          </table>
        ) : <div className="m-satir-ust"><span>{s.urunler}</span><b>{tl(s.tutar)}</b></div>}
        {bakiye != null && <BakiyeSatiri bakiye={bakiye} tutar={Number(s.tutar)} />}
        {hata && <div className="m-uyari kirmizi">{hata}</div>}
        <dl className="m-bilgi">{bilgiler.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {s.notlar && <div style={{ color: '#9A3412' }}>Not: {s.notlar}</div>}
        <div className="m-dugmeler">
          <AraDugmeleri s={s} />
          <a className="m-dugme" href={yolTarifi(s)} target="_blank" rel="noreferrer"><Ikon ad="yol" />Yol tarifi{teyitEden(s) && <small>konum teyitli</small>}</a>
        </div>
        <button className="m-dugme-buyuk yesil" onClick={teslim}>Ödeme al · Teslim et</button>
        <div className="m-dugmeler">
          <button className="m-dugme-ince" onClick={konumKaydet}>Bu adresin konumunu kaydet</button>
          <button className="m-dugme-ince" onClick={kapat}>Kapat</button>
        </div>
      </div>
    </div>
  )
}

function ArizaDetay({ s, kapat, mesaj }: { s: PS; kapat: () => void; mesaj: (m: string) => void }) {
  const [cozum, setCozum] = useState('')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const giderildi = async () => {
    if (!cozum.trim()) { setHata('Ne yaptığınızı kısaca yazın.'); return }
    setBekle(true)
    const r = await gonder('ariza', { siparis_id: s.id, cozum }, `${s.musteri} · arıza giderildi · ${cozum}`)
    setBekle(false)
    if (r.durum === 'hata') setHata(r.hata); else { kapat(); mesaj(r.durum === 'bekliyor' ? `${s.musteri} arızası telefona kaydedildi, internet gelince gidecek.` : `${s.musteri} arızası giderildi.`) }
  }
  return (
    <div className="m-perde" onClick={kapat}>
      <div className="m-kart-alt" style={{ borderTop: `6px solid ${ARIZA_RENK}` }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Arıza kaydı">
        <div className="m-etiketler"><span className="m-etiket" style={{ background: ARIZA_RENK, color: '#fff' }}>⚠ ARIZA KAYDI</span><span className="m-soluk">fiş {s.fis_no} · {saat(s.olusturuldu)}</span></div>
        <b style={{ fontSize: 18 }}>{s.musteri}</b>
        <AdresKutusu s={s} />
        <div style={{ background: '#F5F0FF', borderRadius: 10, padding: 10, whiteSpace: 'pre-wrap', fontSize: 16 }}>{s.notlar}</div>
        <div className="m-dugmeler">
          <AraDugmeleri s={s} />
          <a className="m-dugme" href={yolTarifi(s)} target="_blank" rel="noreferrer"><Ikon ad="yol" />Yol tarifi{teyitEden(s) && <small>konum teyitli</small>}</a>
        </div>
        <textarea className="m-secim" rows={3} value={cozum} onChange={(e) => setCozum(e.target.value)} placeholder="Ne yaptınız? Örn. dedantör değiştirildi, kaçak yok" />
        {hata && <div className="m-uyari kirmizi">{hata}</div>}
        <button className="m-dugme-buyuk" style={{ background: ARIZA_RENK }} disabled={bekle} onClick={giderildi}>{bekle ? 'Kaydediliyor…' : 'Arıza giderildi'}</button>
        <button className="m-dugme-ince" onClick={kapat}>Kapat</button>
      </div>
    </div>
  )
}

// ---------- Teslim Edilenler ----------
// Müşteri adı ve adresi tek satırda; adres yalnız hatırlatmak için, sığmayan sonu … olur
function TeslimAdi({ s }: { s: PS }) {
  const a = s.adres?.trim() || [s.mahalle ?? s.semt, s.apartman, s.dis_kapi && `No ${s.dis_kapi}`].filter(Boolean).join(' · ')
  return <div className="m-tad"><b>{s.musteri}</b>{a && <span className="m-tadres"> · {a}</span>}</div>
}

export function TeslimEdilenler({ plasiyer }: { plasiyer: number | null }) {
  const { liste, hata } = usePlasiyerSiparisleri(plasiyer, true)
  const toplam = (liste ?? []).reduce((t, s) => t + Number(s.tutar), 0)
  const siparisSayisi = (liste ?? []).filter((s) => s.tip !== 'ariza').length
  const emanetler = useEmanetler((liste ?? []).map((s) => s.musteri_id))
  const [birak, setBirak] = useState<PS | null>(null)
  const [mesaj, setMesaj] = useState('')
  return (
    <>
      {hata && <div className="m-uyari kirmizi">{hata}</div>}
      {mesaj && <div className="m-uyari yesil" onClick={() => setMesaj('')}>{mesaj}</div>}
      {birak && <EmanetBirak siparis={birak.id} ad={birak.musteri} mobil kapat={() => setBirak(null)} bitti={() => { setMesaj(`${birak.musteri}: emanet işaretlendi.`); setBirak(null) }} />}
      {liste && liste.length === 0 && <p className="m-bos">Bugün teslim edilen sipariş yok.</p>}
      <div className="m-tablo">
        {liste?.map((s) => (
          s.tip === 'ariza' ? (
            <div key={s.id} className="m-tsatir" style={{ borderLeft: `5px solid ${ARIZA_RENK}` }}>
              <div><TeslimAdi s={s} /><small>{saat(s.teslim_zamani)} · <b style={{ color: ARIZA_RENK }}>Arıza</b> · {s.cozum}</small></div>
            </div>
          ) :
          <div key={s.id} className="m-tsatir">
            <div><TeslimAdi s={s} /><small>{saat(s.teslim_zamani)} · {s.urunler}</small>
              {emanetler[s.musteri_id] && <div><span className="emanet-etiket">Emanet: {emanetYaz(emanetler[s.musteri_id])}</span></div>}
              {/TÜP|DAMACANA/.test(s.urunler ?? '') && <button type="button" className="m-emanet-dugme" onClick={() => { setMesaj(''); setBirak(s) }}>Emanet kaldı</button>}</div>
            <div className="sag"><b>{tl(s.tutar)}</b><small>{odemeAd(s)}</small></div>
          </div>
        ))}
      </div>
      {liste && liste.length > 0 && <div className="m-toplam"><span>Toplam ({siparisSayisi})</span><b>{tl(toplam)}</b></div>}
    </>
  )
}

// ---------- Tahsilat ----------
type Th = { avans: boolean; id: number; zaman: string; tutar: number; yontem: string; aciklama: string | null; musteri: { ad: string | null; soyad: string | null } | null; pos: { ad: string } | null }
const YONTEM: Record<string, string> = { nakit: 'Nakit', kart: 'Kart', havale: 'Banka', cek: 'Çek/Senet', indirim: 'İndirim', iade: 'Depozito iadesi' }
export function Tahsilatlar({ plasiyer, cekYok }: { plasiyer: number | null; cekYok?: boolean }) {
  const [liste, setListe] = useState<Th[] | null>(null)
  const [ekle, setEkle] = useState(false)
  const yukle = useCallback(async () => {
    const bas = new Date(`${gunIst()}T00:00:00+03:00`).toISOString()
    let q = sb.from('tahsilat').select('id, zaman, tutar, yontem, avans, aciklama, musteri(ad, soyad), pos(ad)').neq('durum', 'silindi').gte('zaman', bas).order('zaman', { ascending: false })
    if (plasiyer) q = q.eq('plasiyer_id', plasiyer)
    const { data, error } = await q
    if (error) hataKaydet(error); else setListe((data ?? []) as unknown as Th[])
  }, [plasiyer])
  useEffect(() => { yukle(); addEventListener('is-gitti', yukle); return () => removeEventListener('is-gitti', yukle) }, [yukle])
  const toplam = (liste ?? []).reduce((t, x) => t + Number(x.tutar), 0)
  return (
    <>
      {liste && liste.length === 0 && <p className="m-bos">Bugün tahsilat yok.</p>}
      <div className="m-tablo">
        {liste?.map((x) => (
          <div key={x.id} className="m-tsatir">
            <div><b>{x.musteri ? adSoyad(x.musteri) : '—'}</b><small>{saat(x.zaman)} · {x.avans ? 'Avans' : YONTEM[x.yontem] ?? x.yontem}{x.pos ? ` · ${x.pos.ad}` : ''}</small></div>
            <div className="sag"><b>{tl(x.tutar)}</b></div>
          </div>
        ))}
      </div>
      {liste && liste.length > 0 && <div className="m-toplam"><span>Toplam ({liste.length})</span><b>{tl(toplam)}</b></div>}
      <div className="m-alt-bar"><button className="m-dugme-buyuk" onClick={() => setEkle(true)}>+ Tahsilat ekle</button></div>
      {ekle && <TahsilatPencere taslakAd={`ofisTaslak:tahsilat${plasiyer ?? 0}:${gunIst()}`} plasiyer={plasiyer ?? undefined} cekYok={cekYok} kapat={() => setEkle(false)} bitti={() => { setEkle(false); yukle() }} />}
    </>
  )
}

// ---------- Kasa Raporu ----------
type KasaSatir = { plasiyer_id: number; ciro: number; nakit: number; banka: number; cek: number; indirim: number; pos: Record<string, number>; veresiye: number; fazla?: number; cariden_tahsil: number; masraf: number; toplam_tahsilat: number }
export function KasaRaporu({ plasiyer, degistirir, z, zAc, zKapat }: { plasiyer: number; degistirir: boolean; z: boolean; zAc: () => void; zKapat: () => void }) {
  const [gun, setGun] = useState(gunIst())
  const [k, setK] = useState<KasaSatir | null>(null)
  const [adet, setAdet] = useState<{ teslim: number; ort: number | null }>({ teslim: 0, ort: null })
  const [teslimEtmeli, setTeslimEtmeli] = useState<number | null>(null)
  const [yuklendi, setYuklendi] = useState(false)
  const [avans, setAvans] = useState(0)
  const yukle = useCallback(async () => {
    void gunAvansi(gun, plasiyer).then((l) => setAvans(avansTopla(l)))
    const [a, b, c] = await Promise.all([
      sb.rpc('gunluk_kasa', { p_gun: gun }), sb.rpc('plasiyer_performans', { p_bas: gun, p_bit: gun }), sb.rpc('plasiyer_hesap_durumu', { p_gun: gun }),
    ])
    setK(((a.data ?? []) as KasaSatir[]).find((x) => x.plasiyer_id === plasiyer) ?? null)
    const p = ((b.data ?? []) as { plasiyer_id: number; teslim_sayisi: number; ort_dk: number | null }[]).find((x) => x.plasiyer_id === plasiyer)
    setAdet({ teslim: p?.teslim_sayisi ?? 0, ort: p?.ort_dk ?? null })
    const h = ((c.data ?? []) as { plasiyer_id: number; teslim_etmeli: number }[]).find((x) => x.plasiyer_id === plasiyer)
    setTeslimEtmeli(h ? Number(h.teslim_etmeli) : null)
    setYuklendi(true)
  }, [gun, plasiyer])
  useEffect(() => { setYuklendi(false); void yukle() }, [yukle])
  const kart = Object.values(k?.pos ?? {}).reduce((t, v) => t + Number(v), 0)
  const satir = (ad: string, v: number) => <div className="m-ksatir"><span>{ad}</span><b>{tl(v)}</b></div>
  return (
    <>
      <div className="m-tarih"><input type="date" value={gun} max={gunIst()} onChange={(e) => setGun(e.target.value)} aria-label="Tarih" /></div>
      {yuklendi && z && <><ZRaporu key={`${plasiyer}-${gun}`} plasiyer={plasiyer} gun={gun} nakit={Number(k?.nakit ?? 0)} /><button className="m-dugme-buyuk acik" onClick={zKapat}>Kasa raporuna dön</button></>}
      {yuklendi && !z && <>
        <button className="m-dugme-buyuk" onClick={zAc}>Z RAPORU</button>
        <div className="m-kbaslik">Satışlar</div>
        <div className="m-kkutu">
          <div className="m-ksatir"><span>Teslim edilen</span><b>{adet.teslim} sipariş{adet.ort != null ? ` · ort. ${adet.ort} dk` : ''}</b></div>
          {satir('Ciro', Number(k?.ciro ?? 0))}
          {satir('Veresiye (cari)', Number(k?.veresiye ?? 0))}
        </div>
        <div className="m-kbaslik">Tahsilatlar</div>
        <div className="m-kkutu">
          {satir('Nakit', Number(k?.nakit ?? 0))}
          {satir('Kredi kartı', kart)}
          {avans > 0 && satir('· bunun avansı', avans)}
          {Number(k?.banka) > 0 && satir('Banka', Number(k?.banka))}
          {Number(k?.cek) > 0 && satir('Çek / senet', Number(k?.cek))}
          {Number(k?.indirim) > 0 && satir('İndirim', Number(k?.indirim))}
          {Number(k?.cariden_tahsil) > 0 && satir('Cari tahsilat (içinde)', Number(k?.cariden_tahsil))}
          <div className="m-ksatir toplam"><span>Toplam</span><b>{tl(Number(k?.nakit ?? 0) + kart + Number(k?.banka ?? 0) + Number(k?.cek ?? 0))}</b></div>
        </div>
        <div className="m-kbaslik">Nakit</div>
        <div className="m-kkutu">
          {satir('Cebimden masraf', -Number(k?.masraf ?? 0))}
          {teslimEtmeli != null && <div className="m-ksatir toplam"><span>Teslim edeceğim nakit</span><b>{tl(teslimEtmeli)}</b></div>}
        </div>
        <p className="m-soluk" style={{ padding: '0 4px' }}>Teslim edilecek nakit = bu gün topladığınız nakit − cebinizden ödediğiniz masraf.</p>
        {gun >= new Date(Date.now() + 3 * 3600e3 - 6 * 864e5).toISOString().slice(0, 10) && <Masraflarim key={`${plasiyer}-${gun}`} plasiyer={plasiyer} gun={gun} silebilir={degistirir} degisti={yukle} />}
      </>}
    </>
  )
}

// ---------- Hesap Ekstresi ----------
const ODEME_YAZ: Record<string, string> = { nakit: 'Nakit', kart: 'Kart', havale: 'Banka', cek: 'Çek / senet', indirim: 'İndirim', iade: 'Nakit iade' }
// Harekete dokununca açılan içerik: siparişin ürünleri, tahsilatın şekli
function HareketIci({ s, kalan }: { s: ESatir; kalan: number | undefined }) {
  const bilgi = (ad: string, d: string | null | undefined | false) => (d ? <div className="m-ei"><span>{ad}</span><b>{d}</b></div> : null)
  const saati = s.tarih.slice(11, 16)
  return (
    <div className="m-eic">
      {(s.satirlar ?? []).map((u, i) => <div key={i} className="m-ei e-urun"><span>{Number(u.adet).toLocaleString('tr-TR')} × {u.ad}<small>{tl(u.fiyat)}{Number(u.arizali) > 0 && ` · ${Number(u.arizali)} arızalı değişim`}</small></span><b>{tl(satirTutar(u))}</b></div>)}
      {bilgi('Fiş', s.fis)}{bilgi('Saat', saati !== '00:00' && saati)}
      {bilgi('Ödeme', s.odeme && [ODEME_YAZ[s.odeme] ?? s.odeme, s.banka].filter(Boolean).join(' · '))}
      {bilgi(s.islem === 'Sipariş' ? 'Teslim eden' : 'Tahsil eden', s.kisi)}
      {bilgi('Açıklama', s.aciklama)}{bilgi('Not', s.not)}
      {kalan != null && bilgi('Durum', kalan > 0 ? `${tl(kalan / 100)} ödenmedi` : 'Ödendi')}
      {s.mava && s.islem !== 'Devir' && !s.satirlar?.length && <small className="m-soluk">{s.islem === 'Sipariş' ? 'Ürün bilgisi' : 'Ödeme şekli'} yok.</small>}
    </div>
  )
}
export function HesapEkstresi() {
  const [q, setQ] = useState('')
  const [sonuc, setSonuc] = useState<Sonuc[]>([])
  const [m, setM] = useState<Sonuc | null>(null)
  const [satirlar, setSatirlar] = useState<ESatir[] | null>(null)
  const [acik, setAcik] = useState<number | null>(null)
  const [gizli, setGizli] = useState(false)
  const [yil, setYil] = useState(false)
  useEffect(() => {
    if (m || q.trim().length < 3) { setSonuc([]); return }
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data }) => setSonuc(((data ?? []) as Sonuc[]).slice(0, 15))), 300)
    return () => clearTimeout(t)
  }, [q, m])
  useEffect(() => {
    if (!m) return
    setSatirlar(null); setGizli(false); setAcik(null); setYil(false)
    sb.from('musteri').select('bakiye_goster').eq('id', m.id).single().then(({ data }) => setGizli(data?.bakiye_goster === false))
    sb.rpc('musteri_ekstre_ayrinti', { p_musteri: m.id, p_adet: 200 }).then(({ data, error }) => { if (error) hataKaydet(error); setSatirlar((data as { satirlar?: ESatir[] } | null)?.satirlar ?? []) })
  }, [m])
  const son = satirlar?.[0], ilkMava = satirlar?.findIndex((h) => h.mava) ?? -1 // en yeni üstte
  const kalan = useMemo(() => cariDagit(satirlar ?? []).kalan, [satirlar])
  if (m && gizli) return (
    <>
      <button className="m-dugme-ince" onClick={() => { setM(null); setQ('') }}>← Başka müşteri</button>
      <p className="m-bos">{adSoyad(m)} müşterisinin hesabı telefonda gösterilmiyor. Dükkana sorun.</p>
    </>
  )
  if (!m) return (
    <>
      <div className="m-arama"><Ikon ad="ara" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Müşteri adı ya da telefon" inputMode="search" /></div>
      <div className="m-tablo">
        {sonuc.map((x) => (
          <button key={x.id} className="m-tsatir" onClick={() => setM(x)}>
            <div><b>{adSoyad(x)}</b><small>{[x.semt, x.adres].filter(Boolean).join(' · ')}</small></div>
            <div className="sag"><small>{telefonGoster(x.telefon)}</small></div>
          </button>
        ))}
      </div>
      {q.trim().length >= 3 && sonuc.length === 0 && <p className="m-bos">Müşteri bulunamadı.</p>}
    </>
  )
  return (
    <>
      <div className="m-musteri-bar"><b>{adSoyad(m)}</b><button onClick={() => { setM(null); setSatirlar(null) }}>Değiştir</button></div>
      {son && <div className="m-bakiye"><span>Güncel bakiye</span><b style={{ color: Number(son.bakiye) > 0 ? '#B91C1C' : '#15803D' }}>{tl(son.bakiye)}</b><small>{Number(son.bakiye) > 0 ? 'Müşterinin borcu var' : Number(son.bakiye) < 0 ? 'Müşteri alacaklı' : 'Borcu yok'}</small></div>}
      {satirlar && satirlar.length === 0 && <p className="m-bos">Bu müşterinin hareketi yok.</p>}
      {satirlar && satirlar.length > 0 && <p className="m-soluk" style={{ margin: 0 }}>İçeriğini görmek için harekete dokunun.</p>}
      {satirlar && satirlar.length > 0 && (
        <table className="m-ekstre">
          <thead><tr><th>Tarih</th><th>Borç</th><th>Alacak</th><th>Bakiye</th></tr></thead>
          <tbody>{satirlar.flatMap((h, i) => [
            ...(i === ilkMava ? [<tr key="yil" className="yil" role="button" tabIndex={0} aria-expanded={yil} onClick={() => setYil(!yil)}><td colSpan={3}><b>{yil ? '▾' : '▸'} {MAVA_YIL}</b><small>{yil ? 'Kapatmak için dokunun' : 'Hareketleri görmek için dokunun'}</small></td><td><b>{tl(h.bakiye)}</b></td></tr>] : []),
            ...(h.mava && !yil ? [] : [
            <tr key={h.no} className={acik === h.no ? 'acik' : ''} role="button" tabIndex={0} aria-expanded={acik === h.no} onClick={() => setAcik((a) => (a === h.no ? null : h.no))}>
              <td>{tarih(h.tarih)}<small>{acik === h.no ? '▾' : '▸'} {h.islem}</small></td><td>{Number(h.borc) ? tl(h.borc) : ''}</td><td>{Number(h.alacak) ? tl(h.alacak) : ''}</td><td><b>{tl(h.bakiye)}</b></td></tr>,
            ...(acik === h.no ? [<tr key={`i${h.no}`} className="ic"><td colSpan={4}><HareketIci s={h} kalan={kalan.get(i)} /></td></tr>] : []),
            ]),
          ])}</tbody>
        </table>
      )}
    </>
  )
}

// ---------- Sipariş Al ----------
export function MobilSiparisAl({ plasiyer, bitti, sinirli }: { plasiyer: number | null; bitti: () => void; sinirli: boolean }) {
  // Ürün eklenmiş ama gönderilmemiş sipariş, ekran kapansa da kalır
  const ad = `ofisTaslak:siparis${plasiyer ?? 0}:${gunIst()}`
  const [tas] = useState(() => oku<ReturnType<typeof useSiparis>['taslak']>(ad) ?? undefined)
  const s = useSiparis({ taslak: tas, sinirli })
  const emanetler = useEmanetler([s.musteri?.id])
  const yazi = s.kayit.durum !== 'tamam' && s.taslak.musteri && Object.keys(s.taslak.sepet).length ? JSON.stringify(s.taslak) : ''
  useEffect(() => { if (yazi) yaz(ad, JSON.parse(yazi)); else sil(ad) }, [ad, yazi])
  // Telefondan alınan sipariş, seçili plasiyere yazılır
  useEffect(() => { if (plasiyer && s.musteri) s.setPlasiyerId(plasiyer) }, [plasiyer, s.adresId, s.plasiyerler, s.musteri]) // eslint-disable-line react-hooks/exhaustive-deps
  const grup = s.sekme || s.gruplar[0] || ''
  const urunler = s.fiyatlar.filter((f) => (f.grup ?? 'Diğer') === grup)

  if (!s.musteri) return (
    <>
      <div className="m-arama"><Ikon ad="ara" /><input autoFocus value={s.arama} onChange={(e) => s.setArama(e.target.value)} placeholder="Müşteri adı ya da telefon" inputMode="search" /></div>
      {s.araniyor && !s.sonuclar.length ? <p className="m-bos">Aranıyor…</p> : s.aramaHatasi ? <div className="m-uyari kirmizi">Arama yapılamadı. İnternetinizi kontrol edip yeniden yazın.</div> : s.bulunamadi ? <p className="m-bos">Müşteri bulunamadı. Kayıtlı değilse merkezi arayın.</p> : null}
      <div className="m-tablo">
        {s.sonuclar.map((x) => (
          <button key={x.id} className="m-tsatir" onClick={() => s.musteriAc(x.id)}>
            <div><b>{adSoyad(x)}</b><small>{[x.semt, x.adres].filter(Boolean).join(' · ')}</small></div>
            <div className="sag"><small>{telefonGoster(x.telefon)}</small></div>
          </button>
        ))}
      </div>
      {s.kayit.durum === 'tamam' && <div className="m-uyari yesil">{s.kayit.mesaj}</div>}
    </>
  )

  if (s.kayit.durum === 'tamam') return (
    <div className="m-tamam">
      <b>{s.kayit.mesaj}</b>
      <button className="m-dugme-buyuk" onClick={s.temizle}>Yeni sipariş</button>
      <button className="m-dugme-buyuk acik" onClick={bitti}>Gelen siparişlere git</button>
    </div>
  )

  return (
    <>
      <div className="m-musteri-bar">
        <div><b>{adSoyad(s.musteri)}</b><small>{s.musteri.grup?.ad ?? ''}{s.bakiye != null && s.musteri.bakiye_goster ? ` · bakiye ${tl(s.bakiye)}` : ''}{!s.musteri.cari_verilir ? ' · peşin' : ''}</small></div>
        <button onClick={s.temizle}>Değiştir</button>
      </div>
      {s.musteri.adresler.length > 1 && (
        <select className="m-secim" value={s.adresId ?? ''} onChange={(e) => s.setAdresId(Number(e.target.value))} aria-label="Adres">
          {s.musteri.adresler.map((a) => <option key={a.id} value={a.id}>{[a.semt?.ad, a.metin].filter(Boolean).join(' · ')}</option>)}
        </select>
      )}
      <EmanetUyari l={emanetler[s.musteri.id]} ad={adSoyad(s.musteri)} mobil />
      {s.baskaBekleyen.map((b) => <div key={b.fis_no} className="m-uyari kirmizi">Bu müşterinin {b.plasiyer ? `${b.plasiyer} üzerinde` : 'merkezde'} bekleyen siparişi var: fiş {b.fis_no}, {tarih(b.olusturuldu)} {saat(b.olusturuldu)}</div>)}
      {s.bekleyen.length > 0 && <BekleyenSiparisler idler={s.bekleyen.map((b) => b.id)} />}
      <div className="m-gruplar">
        {s.gruplar.map((g) => <button key={g} className={g === grup ? 'acik' : ''} onClick={() => s.setSekme(g)}>{g}</button>)}
      </div>
      <div className="m-urunler">
        {urunler.map((f) => (
          <button key={f.urun_id} className={s.sepet[f.urun_id] ? 'secili' : ''} onClick={() => s.ekle(f.urun_id)}>
            <span>{urunKisa(f.ad)}</span><b>{tl(f.fiyat)}</b>
            {!!s.sepet[f.urun_id] && <i>{s.sepet[f.urun_id]}</i>}
          </button>
        ))}
      </div>
      {s.satirlar.length > 0 && (
        <div className="m-tablo">
          {s.satirlar.map((x) => (
            <div key={x.f.urun_id} className="m-tsatir">
              <div><b>{urunKisa(x.f.ad)}</b><small>{tl(x.f.fiyat)} × {x.adet}</small></div>
              <div className="m-adet">
                <button onClick={() => s.ekle(x.f.urun_id, -1)} aria-label="Azalt">−</button><b>{x.adet}</b><button onClick={() => s.ekle(x.f.urun_id, 1)} aria-label="Artır">+</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <input className="m-secim" value={s.notlar} onChange={(e) => s.setNotlar(e.target.value)} placeholder="Not (isteğe bağlı)" />
      {s.kayit.durum === 'hata' && <div className="m-uyari kirmizi">{s.kayit.mesaj}</div>}
      <div className="m-alt-bar">
        <div className="m-toplam" style={{ position: 'static', margin: 0 }}><span>Toplam</span><b>{tl(s.toplam)}</b></div>
        <button className="m-dugme-buyuk yesil" disabled={!s.satirlar.length || s.kayit.durum === 'kaydediliyor'} onClick={s.kaydet}>Siparişi kaydet</button>
      </div>
    </>
  )
}


// ---------- Talep fişi (plasiyer deposundaki eksikler için merkeze istek) ----------
export function TalepEkrani({ plasiyer, degistirir }: { plasiyer: number; degistirir: boolean }) {
  const [urunler, setUrunler] = useState<{ id: number; ad: string }[]>([])
  const [mevcut, setMevcut] = useState<Record<number, number>>({})
  const [form, setForm, formSil] = useTaslak<{ adet: Record<number, string>; acil: boolean; notu: string }>(`talep:${plasiyer}:${gunIst()}`, { adet: {}, acil: false, notu: '' })
  const { adet, acil, notu } = form
  const [mesaj, setMesaj] = useState<{ t: string; m: string } | null>(null)
  const [bekle, setBekle] = useState(false)
  const [liste, setListe] = useState<Talep[]>([])
  const yukle = useCallback(() => { talepleriGetir({ plasiyer, gun: 3 }).then(setListe, (e) => setMesaj({ t: 'kirmizi', m: hataMetni(e) })) }, [plasiyer])
  useEffect(() => {
    sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true).order('sira').then(({ data }) => setUrunler(data ?? []))
    sb.from('plasiyer').select('depo_id').eq('id', plasiyer).maybeSingle().then(async ({ data }) => {
      const d = data?.depo_id; if (!d) return
      const { data: dd } = await sb.rpc('depo_durum', { p_gun: gunIst(), p_depo: d })
      setMevcut(Object.fromEntries(((dd ?? []) as { urun_id: number; beklenen_dolu: number; beklenen_arizali: number }[]).map((x) => [x.urun_id, x.beklenen_dolu - x.beklenen_arizali])))
    })
    yukle()
    const k = sb.channel(`talep-${plasiyer}`).on('postgres_changes', { event: '*', schema: 'public', table: 'talep' }, () => yukle()).subscribe()
    return () => { sb.removeChannel(k) }
  }, [plasiyer, yukle])
  const gonder = async () => {
    const satirlar = urunler.map((u) => ({ urun_id: u.id, adet: Number(adet[u.id]) || 0 })).filter((x) => x.adet > 0)
    if (!satirlar.length) { setMesaj({ t: 'kirmizi', m: 'En az bir ürün adedi yazın.' }); return }
    setBekle(true)
    const { error } = await sb.rpc('talep_olustur', { p: { plasiyer_id: plasiyer, acil, notu, satirlar } })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj({ t: 'kirmizi', m: hataMetni(error) }); return }
    formSil(); setMesaj({ t: 'yesil', m: 'Talep merkeze gönderildi.' }); yukle()
  }
  const iptal = async (t: Talep) => {
    if (!confirm('Talep iptal edilsin mi?')) return
    const { error } = await sb.rpc('talep_sonuclandir', { p_talep: t.id, p_durum: 'iptal' })
    if (error) setMesaj({ t: 'kirmizi', m: hataMetni(error) }); else yukle()
  }
  return (
    <>
      {mesaj && <div className={`m-uyari ${mesaj.t}`} onClick={() => setMesaj(null)}>{mesaj.m}</div>}
      <div className="m-kbaslik">Eksik ürünler · istenen dolu adet</div>
      <div className="m-kkutu">
        {urunler.map((u) => (
          <div key={u.id} className="m-ksatir" style={{ alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column' }}><span>{urunKisa(u.ad)}</span>{mevcut[u.id] != null && <small className="m-soluk">depoda: {mevcut[u.id]}</small>}</div>
            <input inputMode="numeric" style={{ width: 80, padding: 10, fontSize: 18, textAlign: 'right', borderRadius: 10, border: '1px solid #D5DAE0' }}
              value={adet[u.id] ?? ''} onChange={(e) => setForm({ ...form, adet: { ...adet, [u.id]: e.target.value.replace(/\D/g, '') } })} placeholder="0" aria-label={u.ad} />
          </div>
        ))}
      </div>
      <textarea className="m-secim" rows={2} value={notu} onChange={(e) => setForm({ ...form, notu: e.target.value })} placeholder="Not (isteğe bağlı)" />
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 16, fontWeight: 700, color: acil ? '#B91C1C' : undefined }}>
        <input type="checkbox" checked={acil} onChange={(e) => setForm({ ...form, acil: e.target.checked })} style={{ width: 22, height: 22 }} />Acil talep
      </label>
      <button className="m-dugme-buyuk" disabled={bekle} onClick={gonder}>{bekle ? 'Gönderiliyor…' : 'Talebi gönder'}</button>
      {liste.length > 0 && <div className="m-kbaslik" style={{ marginBottom: 0 }}>Son taleplerim</div>}
      <div className="m-liste">
        {liste.map((t) => {
          const [d, renk] = TALEP_DURUM[t.durum] ?? [t.durum, '#374151']
          return (
            <div key={t.id} className="m-satir" style={{ borderLeftColor: renk }}>
              <div className="m-satir-ust"><b>{tarih(t.zaman)} {saat(t.zaman)}{t.acil ? ' · ACİL' : ''}</b><span style={{ color: renk, fontWeight: 700 }}>{d}</span></div>
              {t.satirlar.map((s) => <div key={s.urun_id} className="m-satir-ust"><span>{urunKisa(s.urun?.ad ?? '')}</span><span>{s.istenen}{s.verilen != null ? ` → ${s.verilen} geldi` : ''}</span></div>)}
              {t.notu && <div className="m-soluk">Not: {t.notu}</div>}
              {t.cevap_notu && <div style={{ color: renk }}>Merkez: {t.cevap_notu}</div>}
              {degistirir && t.durum === 'bekliyor' && <button className="m-dugme-ince" onClick={() => iptal(t)}>İptal et</button>}
            </div>
          )
        })}
      </div>
    </>
  )
}
