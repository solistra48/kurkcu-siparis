import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, saat, dakikaGecti, bekleRengi, hataMetni, telefonGoster } from '../lib/format'
import { TeslimPencere, type S } from './Pano'
import { TahsilatPencere } from './Kasa'
import { siparisUyarilari, useUyariSesi, useBildirimIzni, bildirimDestekli, GECIKME_DK } from '../lib/bildirim'
import { MERKEZ_DEPO } from '../lib/merkez'

type PS = {
  id: number; fis_no: number; durum: 'yeni' | 'yolda' | 'teslim' | 'iptal'; odeme_durumu: string; olusturuldu: string; teslim_zamani: string | null
  ileri_tarih: string | null; notlar: string | null; plasiyer_id: number | null; musteri_id: number; musteri: string; cari_verilir: boolean
  adres_id: number | null; adres: string | null; tarif: string | null; apartman: string | null; dis_kapi: string | null; ic_kapi: string | null
  enlem: number | null; boylam: number | null; semt: string | null; mahalle: string | null; telefon: string | null; arayan_numara: string | null
  urunler: string | null; tutar: number; odeme_yontemi: string | null; tekrar_arama: number; son_arama: string | null
}
type Ozet = { nakit: number; kart: number; teslim_etmeli: number | null; masraf: number }

const odemeEtiket = (s: PS): [string, string] => s.odeme_durumu === 'cari' ? ['Cari', 'mavi'] : s.odeme_durumu === 'tahsil_edildi' ? ['Ödendi', 'yesil'] : !s.cari_verilir ? ['Peşin al', 'kirmizi'] : ['Tahsil edilecek', '']
const yolTarifi = (s: PS) => s.enlem && s.boylam
  ? `https://www.google.com/maps/dir/?api=1&destination=${s.enlem},${s.boylam}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([s.adres, s.mahalle, s.semt, 'Marmaris'].filter(Boolean).join(' '))}`

export default function Plasiyer({ plasiyerId, yonetici, sayimaGit, gunSonuGit }: { plasiyerId: number | null; yonetici: boolean; sayimaGit: () => void; gunSonuGit: () => void }) {
  const [secili, setSecili] = useState<number | null>(() => plasiyerId ?? (Number(localStorage.getItem('plasiyer_ekrani')) || null))
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [liste, setListe] = useState<PS[]>([])
  const [yuklendi, setYuklendi] = useState(false)
  const [ozet, setOzet] = useState<Ozet | null>(null)
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  const [teslimEdilen, setTeslimEdilen] = useState<PS | null>(null)
  const [tahsilat, setTahsilat] = useState<false | true | PS>(false)
  const [teslimAcik, setTeslimAcik] = useState(false)
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [tik, setTik] = useState(0)
  const izin = useBildirimIzni()
  const [depoVar, setDepoVar] = useState(false) // merkezdeki plasiyerler sayım yapmaz
  useEffect(() => { if (secili) sb.from('plasiyer').select('depo_id').eq('id', secili).maybeSingle().then(({ data }) => setDepoVar(!!data?.depo_id && data.depo_id !== MERKEZ_DEPO)) }, [secili])

  useEffect(() => { if (secili) localStorage.setItem('plasiyer_ekrani', String(secili)) }, [secili])
  useEffect(() => {
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
    if (yonetici) sb.from('plasiyer').select('id, ad').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPlasiyerler(data ?? []))
  }, [yonetici])

  const yukle = useCallback(async () => {
    if (!secili) return
    const bugun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
    const [l, k, h] = await Promise.all([
      sb.from('plasiyer_siparisleri').select('*').eq('plasiyer_id', secili).order('olusturuldu'),
      sb.rpc('gunluk_kasa', { p_gun: bugun }),
      sb.rpc('plasiyer_hesap_durumu', { p_gun: bugun }),
    ])
    const e = l.error ?? k.error ?? h.error
    if (e) { hataKaydet(e); setMesaj(['kirmizi', hataMetni(e)]); return }
    setListe((l.data ?? []) as PS[]); setYuklendi(true)
    const ks = ((k.data ?? []) as { plasiyer_id: number; nakit: number; pos: Record<string, number>; masraf: number }[]).find((x) => x.plasiyer_id === secili)
    const hs = ((h.data ?? []) as { plasiyer_id: number; teslim_etmeli: number }[]).find((x) => x.plasiyer_id === secili)
    setOzet({ nakit: Number(ks?.nakit ?? 0), kart: Object.values(ks?.pos ?? {}).reduce((a, b) => a + Number(b), 0), masraf: Number(ks?.masraf ?? 0), teslim_etmeli: hs ? Number(hs.teslim_etmeli) : null })
  }, [secili])

  useEffect(() => {
    yukle()
    const kanal = sb.channel('plasiyer-ekrani').on('postgres_changes', { event: '*', schema: 'public', table: 'siparis' }, () => yukle())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'siparis_uyari' }, () => yukle()).subscribe()
    const t = setInterval(() => setTik((x) => x + 1), 30000)
    return () => { sb.removeChannel(kanal); clearInterval(t) }
  }, [yukle])

  const yolaCik = async (s: PS) => {
    const { error } = await sb.rpc('siparis_yolda', { p_siparis: s.id })
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]) } else yukle()
  }
  const konumKaydet = (s: PS) => {
    if (!s.adres_id) return
    if (!navigator.geolocation) return setMesaj(['kirmizi', 'Bu cihaz konum vermiyor.'])
    if (s.enlem && !yonetici) return setMesaj(['kirmizi', 'Bu adresin konumu kayıtlı. Değiştirmek için merkezi arayın.'])
    setMesaj(['turuncu', 'Konum alınıyor…'])
    navigator.geolocation.getCurrentPosition(async (p) => {
      const { error } = await sb.rpc('adres_konum_kaydet', { p_adres: s.adres_id, p_enlem: p.coords.latitude, p_boylam: p.coords.longitude })
      if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]) } else { setMesaj(['yesil', `${s.musteri} adresinin konumu kaydedildi.`]); yukle() }
    }, () => setMesaj(['kirmizi', 'Konum alınamadı. Telefonda konum iznini açın.']), { enableHighAccuracy: true, timeout: 15000 })
  }

  const bekleyen = liste.filter((s) => s.durum === 'yeni' || s.durum === 'yolda')
  const teslim = liste.filter((s) => s.durum === 'teslim').reverse()
  const uyarilar = useMemo(() => (yuklendi ? siparisUyarilari(liste) : null), [liste, tik, yuklendi]) // eslint-disable-line react-hooks/exhaustive-deps
  useUyariSesi(uyarilar)
  const geciken = (uyarilar ?? []).filter((u) => u.anahtar.startsWith('gec-')).length
  const arayan = bekleyen.filter((s) => s.tekrar_arama)

  return (
    <main className="plasiyer-ekran">
      {yonetici && (
        <select className="giris-kutu" value={secili ?? ''} onChange={(e) => setSecili(Number(e.target.value) || null)} aria-label="Plasiyer">
          <option value="">Plasiyer seçin</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
        </select>
      )}
      {!secili ? <p className="soluk">{yonetici ? 'Hangi plasiyerin ekranını görmek istediğinizi seçin.' : 'Hesabınıza plasiyer atanmamış. Yöneticiye haber verin.'}</p> : (
        <>
          <div className="pl-ozet">
            <div><span>Bekleyen</span><b>{bekleyen.length}</b></div>
            <div><span>Teslim</span><b>{teslim.length}</b></div>
            <div><span>Nakit</span><b>{tl(ozet?.nakit ?? 0)}</b></div>
            <div><span>Kart</span><b>{tl(ozet?.kart ?? 0)}</b></div>
          </div>
          {ozet?.teslim_etmeli != null && <div className="uyari turuncu">Teslim edilecek nakit (son hesaptan beri, masraflar düşülmüş): <b>{tl(ozet.teslim_etmeli)}</b></div>}
          {mesaj && <div className={`uyari ${mesaj[0]}`} onClick={() => setMesaj(null)}>{mesaj[1]}</div>}
          {arayan.length > 0 && <div className="uyari kirmizi"><b>Müşteri tekrar aradı: {arayan.map((s) => s.musteri).join(', ')}</b></div>}
          {geciken > 0 && <div className="uyari kirmizi">{geciken} sipariş {GECIKME_DK} dakikayı geçti.</div>}
          {bildirimDestekli() && izin.izin === 'default' && <button className="dugme" onClick={izin.iste}>Bildirimleri aç</button>}

          {bekleyen.length === 0 && <div className="kart" style={{ alignItems: 'center' }}><b>Bekleyen sipariş yok</b><span className="soluk">Yeni sipariş gelince burada görünür.</span></div>}
          {bekleyen.map((s) => {
            const dk = dakikaGecti(s.olusturuldu); const renk = bekleRengi(dk); const [et, er] = odemeEtiket(s)
            const kapi = [s.apartman, s.dis_kapi && `No ${s.dis_kapi}`, s.ic_kapi && `D ${s.ic_kapi}`].filter(Boolean).join(' · ')
            return (
              <div key={s.id} className="pl-kart" style={{ borderLeftColor: renk }}>
                <div className="pl-ust"><b>{s.musteri}</b><span style={{ color: renk, fontWeight: 700 }}>{dk < 600 ? `${dk} dk` : saat(s.olusturuldu)}</span></div>
                <div className="pl-adres">{[s.semt, s.mahalle].filter(Boolean).join(' / ')}{s.adres ? ` · ${s.adres}` : ''}{kapi ? ` · ${kapi}` : ''}</div>
                {s.tarif && <div className="soluk">Tarif: {s.tarif}</div>}
                <div className="pl-urun">{s.urunler}</div>
                {s.notlar && <div style={{ color: 'var(--vurgu-yazi)' }}>Not: {s.notlar}</div>}
                {!!s.tekrar_arama && <span className="etiket kirmizi" style={{ alignSelf: 'flex-start' }}>Müşteri tekrar aradı{s.tekrar_arama > 1 ? ` ×${s.tekrar_arama}` : ''} · {saat(s.son_arama)}</span>}
                <div className="pl-ust"><span className={`etiket ${er}`}>{et}</span><b style={{ fontSize: 18 }}>{tl(s.tutar)}</b></div>
                <div className="pl-dugmeler">
                  {(s.arayan_numara ?? s.telefon) && <a className="dugme" href={`tel:${s.arayan_numara ?? s.telefon}`}>Ara {telefonGoster(s.arayan_numara ?? s.telefon)}</a>}
                  <a className="dugme" href={yolTarifi(s)} target="_blank" rel="noreferrer">Yol tarifi{s.enlem ? ' ●' : ''}</a>
                  <button className="dugme" onClick={() => konumKaydet(s)} disabled={!s.adres_id}>Konumu kaydet</button>
                </div>
                <div className="pl-dugmeler">
                  {s.durum === 'yeni' && <button className="dugme koyu" onClick={() => yolaCik(s)}>Yola çıktım</button>}
                  <button className="dugme ana" onClick={() => setTeslimEdilen(s)}>Teslim et</button>
                </div>
              </div>
            )
          })}

          {teslim.length > 0 && (
            <div className="kart">
              <button className="pl-baslik" onClick={() => setTeslimAcik((x) => !x)}>Bugün teslim edilenler ({teslim.length}) {teslimAcik ? '▲' : '▼'}</button>
              {teslimAcik && teslim.map((s) => (
                <div key={s.id} className="pl-satir">
                  <span>{saat(s.teslim_zamani)} · {s.musteri}<br /><span className="soluk kucuk">{s.urunler}</span></span>
                  <span style={{ textAlign: 'right' }}>{tl(s.tutar)}<br /><span className="soluk kucuk">{s.odeme_durumu === 'cari' ? 'Cari' : s.odeme_yontemi ?? ''}</span></span>
                </div>
              ))}
            </div>
          )}

          <div className="pl-dugmeler alt">
            <button className="dugme buyuk" onClick={() => setTahsilat(true)}>Tahsilat al</button>
            <button className="dugme buyuk koyu" onClick={gunSonuGit}>Gün sonu</button>
            {depoVar && <button className="dugme buyuk koyu" onClick={sayimaGit}>Depo sayımı</button>}
          </div>
        </>
      )}
      {teslimEdilen && <TeslimPencere s={teslimEdilen as unknown as S} poslar={poslar} kapat={() => setTeslimEdilen(null)} bitti={() => { setTeslimEdilen(null); setMesaj(['yesil', `${teslimEdilen.musteri} teslim edildi.`]); yukle() }} />}
      {tahsilat && <TahsilatPencere taslakAd={`ofisTaslak:tahsilat${secili ?? 0}:${new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)}`} plasiyer={secili ?? undefined} kapat={() => setTahsilat(false)} bitti={() => { setTahsilat(false); setMesaj(['yesil', 'Tahsilat kaydedildi.']); yukle() }} />}
    </main>
  )
}
