import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { sb, sorunBildir } from './lib/supabase'
import { hataMetni } from './lib/format'
import Giris from './pages/Giris'
import SiparisAl from './pages/SiparisAl'
import SiparisAlKlasik from './pages/SiparisAlKlasik'
import SiparisYonetimi from './pages/SiparisYonetimi'
import Pano from './pages/Pano'
import Kasa from './pages/Kasa'
import BorcluListesi from './pages/Borclu'
import DepoFisleri from './pages/DepoFisleri'
import Raporlar from './pages/Raporlar'
import Tanimlar from './pages/Tanimlar'
import Musteriler from './pages/Musteriler'
import Talepler from './pages/Talepler'
import AlisFaturalari from './pages/AlisFaturalari'
import KomutSiparis from './components/KomutSiparis'
import DepoSayfa from './pages/Depo'
import Plasiyer from './pages/Plasiyer'
import GunSonu from './pages/GunSonu'
import Mobil from './mobil/Mobil'
import { Capacitor } from '@capacitor/core'

// Telefon uygulamasında (APK) her açılış telefon ekranlarıyla başlar; web'e sadece yönetici geçebilir
const UYGULAMA = Capacitor.isNativePlatform()

// Telefonda (dar ekran ya da Android uygulaması) sade görünüm açılır
const telefonMu = () => innerWidth < 760 || !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()

type Sayfa = 'siparis' | 'yonetim' | 'pano' | 'kasa' | 'depo' | 'plasiyer' | 'gunsonu' | 'borclu' | 'fis' | 'rapor' | 'tanim' | 'musteri' | 'talep' | 'alis'
type Ben = { rol: string; plasiyer_id: number | null }

export default function App() {
  const [oturum, setOturum] = useState<Session | null | undefined>(undefined)
  const [sayfa, setSayfa] = useState<Sayfa>(() => (location.hash === '#yonetim' ? 'yonetim' : location.hash === '#pano' ? 'pano' : location.hash === '#kasa' ? 'kasa' : location.hash === '#depo' ? 'depo' : location.hash === '#plasiyer' ? 'plasiyer' : location.hash === '#gunsonu' ? 'gunsonu' : location.hash === '#borclu' ? 'borclu' : location.hash === '#fis' ? 'fis' : location.hash === '#rapor' ? 'rapor' : location.hash === '#tanim' ? 'tanim' : location.hash === '#musteri' ? 'musteri' : location.hash === '#talep' ? 'talep' : location.hash === '#alis' ? 'alis' : 'siparis'))
  const [sorunAcik, setSorunAcik] = useState(false)
  const [yedekAcik, setYedekAcik] = useState(false)
  const [komutAcik, setKomutAcik] = useState(false)
  const [bekleyenTalep, setBekleyenTalep] = useState(0)
  useEffect(() => {
    if (!oturum) return
    const say = () => sb.from('talep').select('id', { count: 'exact', head: true }).eq('durum', 'bekliyor').then(({ count }) => setBekleyenTalep(count ?? 0))
    say()
    const k = sb.channel('talep-sayac').on('postgres_changes', { event: '*', schema: 'public', table: 'talep' }, say).subscribe()
    return () => { sb.removeChannel(k) }
  }, [oturum])
  const [ben, setBen] = useState<Ben | null>(null)
  const [klasik, setKlasik] = useState(() => localStorage.getItem('gorunum') !== 'yeni')
  const [mobil, setMobil] = useState(() => {
    if (UYGULAMA) return sessionStorage.getItem('web') !== '1'
    const t = localStorage.getItem('mobil'); return t ? t === '1' : telefonMu()
  })
  const mobilSec = (v: boolean) => {
    if (UYGULAMA) sessionStorage.setItem('web', v ? '0' : '1'); else localStorage.setItem('mobil', v ? '1' : '0')
    setMobil(v)
  }
  useEffect(() => { localStorage.setItem('gorunum', klasik ? 'klasik' : 'yeni') }, [klasik])

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setOturum(data.session))
    const { data } = sb.auth.onAuthStateChange((_e, s) => setOturum(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const uid = oturum?.user.id
    if (!uid) { setBen(null); return }
    sb.from('personel').select('rol, plasiyer_id').eq('user_id', uid).maybeSingle().then(({ data }) => {
      setBen(data ?? { rol: '', plasiyer_id: null })
      if (data?.rol === 'plasiyer') setSayfa((x) => (x === 'depo' || x === 'gunsonu' ? x : 'plasiyer'))
    })
  }, [oturum?.user.id])
  const sadecePlasiyer = ben?.rol === 'plasiyer'

  useEffect(() => { history.replaceState(null, '', `${location.pathname}${location.search}#${sayfa}`) }, [sayfa])

  if (oturum === undefined) return <div className="giris-sayfa" />
  if (!oturum) return <Giris />

  if (!ben) return <div className="giris-sayfa" />
  const webeGecebilir = UYGULAMA ? ben.rol === 'yonetici' : !sadecePlasiyer
  if (sadecePlasiyer || mobil || !webeGecebilir) return <Mobil ben={ben} bilgisayaraGec={webeGecebilir ? () => mobilSec(false) : undefined} />

  const kullanici = oturum.user.email?.split('@')[0] ?? ''
  return (
    <>
      <header className="ust">
        <div className="logo"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="Kürkçü Ticaret" /></div>
        <nav className="menu">
          {!sadecePlasiyer && <>
            <button className={sayfa === 'siparis' ? 'acik' : ''} onClick={() => setSayfa('siparis')}>Sipariş Al</button>
            <button className={sayfa === 'yonetim' ? 'acik' : ''} onClick={() => setSayfa('yonetim')}>Sipariş Yönetimi</button>
            <button className={sayfa === 'pano' ? 'acik' : ''} onClick={() => setSayfa('pano')}>Pano</button>
            <button className={sayfa === 'musteri' ? 'acik' : ''} onClick={() => setSayfa('musteri')}>Müşteri Yönetimi</button>
            <button className={sayfa === 'kasa' ? 'acik' : ''} onClick={() => setSayfa('kasa')}>Günlük Kasa</button>
            <button className={sayfa === 'borclu' ? 'acik' : ''} onClick={() => setSayfa('borclu')}>Müşteri Bakiyesi</button>
          </>}
          <button className={sayfa === 'plasiyer' ? 'acik' : ''} onClick={() => setSayfa('plasiyer')}>{sadecePlasiyer ? 'Siparişlerim' : 'Plasiyer'}</button>
          <button className={sayfa === 'gunsonu' ? 'acik' : ''} onClick={() => setSayfa('gunsonu')}>Gün Sonu</button>
          <button className={sayfa === 'depo' ? 'acik' : ''} onClick={() => setSayfa('depo')}>Depo Sayımı</button>
          {!sadecePlasiyer && <>
            <button className={sayfa === 'alis' ? 'acik' : ''} onClick={() => setSayfa('alis')}>Alış Faturaları</button>
            <button className={sayfa === 'fis' ? 'acik' : ''} onClick={() => setSayfa('fis')}>Depo Fişleri</button>
            <button className={sayfa === 'talep' ? 'acik' : ''} onClick={() => setSayfa('talep')}>Talepler{bekleyenTalep ? <span className="etiket kirmizi" style={{ marginLeft: 6 }}>{bekleyenTalep}</span> : null}</button>
            <button className={sayfa === 'rapor' ? 'acik' : ''} onClick={() => setSayfa('rapor')}>Raporlar</button>
            <button className={sayfa === 'tanim' ? 'acik' : ''} onClick={() => setSayfa('tanim')}>Tanımlar</button>
          </>}
        </nav>
        <div className="sag">
          {sayfa === 'siparis' && <button onClick={() => setKlasik((k) => !k)} title="Sipariş Al görünümünü değiştir">Görünüm: {klasik ? 'Klasik' : 'Yeni'}</button>}
          <button onClick={() => mobilSec(true)}>Telefon görünümü</button>
          {!sadecePlasiyer && <button onClick={() => setKomutAcik(true)} title="Yazarak sipariş ver">⚡ Komutla sipariş</button>}
          {ben?.rol === 'yonetici' && <button onClick={() => setYedekAcik(true)}>Yedekler</button>}
          <button onClick={() => setSorunAcik(true)}>Sorun bildir</button>
          <span>{kullanici}</span>
          <button onClick={() => sb.auth.signOut()}>Çıkış</button>
        </div>
      </header>
      {sayfa === 'yonetim' && !sadecePlasiyer ? <SiparisYonetimi siparisAl={() => setSayfa('siparis')} />
        : sayfa === 'borclu' && !sadecePlasiyer ? <BorcluListesi />
        : sayfa === 'fis' && !sadecePlasiyer ? <DepoFisleri yonetici={ben?.rol === 'yonetici'} />
        : sayfa === 'rapor' && !sadecePlasiyer ? <Raporlar yonetici={ben?.rol === 'yonetici'} />
        : sayfa === 'talep' && !sadecePlasiyer ? <Talepler />
        : sayfa === 'alis' && !sadecePlasiyer ? <AlisFaturalari yonetici={ben?.rol === 'yonetici'} />
        : sayfa === 'musteri' && !sadecePlasiyer ? <Musteriler yonetici={ben?.rol === 'yonetici'} />
        : sayfa === 'tanim' && !sadecePlasiyer ? <Tanimlar yonetici={ben?.rol === 'yonetici'} />
        : sayfa === 'gunsonu' ? <GunSonu plasiyerId={ben?.plasiyer_id ?? null} yonetici={ben?.rol === 'yonetici'} />
        : sadecePlasiyer && sayfa !== 'depo' ? <Plasiyer plasiyerId={ben!.plasiyer_id} yonetici={false} sayimaGit={() => setSayfa('depo')} gunSonuGit={() => setSayfa('gunsonu')} />
        : sayfa === 'plasiyer' ? <Plasiyer plasiyerId={ben?.plasiyer_id ?? null} yonetici={ben?.rol === 'yonetici'} sayimaGit={() => setSayfa('depo')} gunSonuGit={() => setSayfa('gunsonu')} />
        : sayfa === 'siparis' ? (klasik ? <SiparisAlKlasik /> : <SiparisAl />) : sayfa === 'pano' ? <Pano /> : sayfa === 'depo' ? <DepoSayfa /> : <Kasa />}
      {komutAcik && <KomutSiparis kapat={() => setKomutAcik(false)} />}
      {yedekAcik && <YedekPencere kapat={() => setYedekAcik(false)} />}
      {sorunAcik && <SorunPencere ekran={sayfa} kapat={() => setSorunAcik(false)} />}
    </>
  )
}

function SorunPencere({ ekran, kapat }: { ekran: string; kapat: () => void }) {
  const [metin, setMetin] = useState('')
  const [durum, setDurum] = useState<'' | 'gonderiliyor' | 'tamam' | string>('')
  const gonder = async () => {
    setDurum('gonderiliyor')
    try { await sorunBildir(ekran, metin); setDurum('tamam') } catch (e) { setDurum(hataMetni(e)) }
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Sorun bildir">
        <h2 style={{ fontSize: 18 }}>Sorun bildir</h2>
        {durum === 'tamam' ? (
          <>
            <div className="uyari yesil">Kaydedildi. Claude'a "sorun bildirdim" yazmanız yeterli, ayrıntılar kayıtta.</div>
            <button className="dugme koyu" onClick={kapat}>Tamam</button>
          </>
        ) : (
          <>
            <label className="alan">Ne oldu? (kısa yazın)
              <textarea className="giris-kutu" rows={4} value={metin} onChange={(e) => setMetin(e.target.value)} placeholder="Örn. Kaydet'e bastım, hiçbir şey olmadı" />
            </label>
            {durum && durum !== 'gonderiliyor' && <div className="uyari kirmizi">{durum}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="dugme" onClick={kapat}>Vazgeç</button>
              <button className="dugme ana" disabled={durum === 'gonderiliyor'} onClick={gonder}>Gönder</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function YedekPencere({ kapat }: { kapat: () => void }) {
  const [dosyalar, setDosyalar] = useState<{ name: string; boyut: number }[] | null>(null)
  const [hata, setHata] = useState('')
  useEffect(() => {
    sb.storage.from('yedek').list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } }).then(({ data, error }) => {
      if (error) setHata(hataMetni(error))
      else setDosyalar((data ?? []).map((d) => ({ name: d.name, boyut: Number(d.metadata?.size ?? 0) })))
    })
  }, [])
  const indir = async (ad: string) => {
    const { data, error } = await sb.storage.from('yedek').createSignedUrl(ad, 60, { download: true })
    if (error) setHata(hataMetni(error)); else location.href = data.signedUrl
  }
  const tarih = (ad: string) => ad.match(/(\d{4})-(\d{2})-(\d{2})/)?.slice(1).reverse().join('.') ?? ad
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yedekler">
        <h2 style={{ fontSize: 18 }}>Gece yedekleri</h2>
        <p style={{ margin: 0, color: '#5B6472', fontSize: 14 }}>Her gece 03:17'de tüm veriler yedeklenir, son 30 gün saklanır. Haftada bir en yenisini indirip bilgisayarınızda saklayın.</p>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {!dosyalar ? !hata && <p>Yükleniyor…</p> : dosyalar.length === 0 ? <p>Henüz yedek yok.</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflow: 'auto' }}>
            {dosyalar.map((d) => (
              <div key={d.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: '1px solid #EEF0F3' }}>
                <span><b>{tarih(d.name)}</b> <small style={{ color: '#5B6472' }}>{(d.boyut / 1048576).toFixed(1)} MB</small></span>
                <button className="dugme" onClick={() => indir(d.name)}>İndir</button>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button className="dugme koyu" onClick={kapat}>Kapat</button></div>
      </div>
    </div>
  )
}
