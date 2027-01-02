import ParaTesti from './components/ParaTesti'
import { hatArarGetir } from './lib/cepHat'
import { cepAdresiGetir } from './lib/cep'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { sb, sorunBildir } from './lib/supabase'
import { hataMetni } from './lib/format'
import { pencereVar, useTuslar } from './lib/tus'
import Kullanicilar from './pages/Kullanicilar'
import Giris from './pages/Giris'
import WhatsappListesi from './components/WhatsappListesi'
import AramaListesi from './components/AramaListesi'
import SiparisKutulari from './components/SiparisKutulari'
import { useKutular } from './lib/kutular'
import MagazaSatis from './pages/MagazaSatis'
import TahsilatYonetimi from './pages/TahsilatYonetimi'
import Arniva from './pages/Arniva'
import EmanetListesi from './pages/EmanetListesi'
import MusteriStok from './pages/MusteriStok'
import { useMasrafOnay } from './lib/masrafOnay'
import MusteriEkstresi from './pages/MusteriEkstresi'
import CariYaslandirma from './pages/CariYaslandirma'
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
import { useTema } from './lib/tema'
import DriveYedek from './components/DriveYedek'
import UstMenu from './components/UstMenu'
import CariAktarim from './pages/CariAktarim'
import MilangazBilgi from './components/MilangazBilgi'
import SaatiGelen from './components/SaatiGelen'
import MolaPencere from './components/MolaPencere'
import { molada, useMolalar } from './lib/mola'
import KomutSiparis from './components/KomutSiparis'
import DepoSayfa from './pages/Depo'
import TupHesabi from './pages/TupHesabi'
import GonderimHatalari from './components/GonderimHatalari'
import TahsilatciKutusu from './components/TahsilatciKutusu'
import SozKutusu from './components/SozKutusu'
import Depolar from './pages/Depolar'
import Plasiyer from './pages/Plasiyer'
import GunSonu from './pages/GunSonu'
import Mobil from './mobil/Mobil'
import { Capacitor } from '@capacitor/core'

// Telefon uygulamasında (APK) her açılış telefon ekranlarıyla başlar; web'e sadece yönetici geçebilir
const UYGULAMA = Capacitor.isNativePlatform()

// Telefonda (dar ekran ya da Android uygulaması) sade görünüm açılır
const telefonMu = () => innerWidth < 760 || !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()

const SAYFALAR = ['siparis', 'yonetim', 'tahsilat', 'magaza', 'pano', 'kasa', 'depo', 'plasiyer', 'gunsonu', 'borclu', 'fis', 'rapor', 'tanim', 'musteri', 'talep', 'alis', 'aktarim', 'tup', 'anadepo', 'depolar', 'mustok', 'ekstre', 'cariyas', 'emanet', 'arniva'] as const
export type Sayfa = (typeof SAYFALAR)[number]
type Ben = { rol: string; plasiyer_id: number | null; depocu?: boolean; depo_giris?: boolean }

export default function App() {
  const [oturum, setOturum] = useState<Session | null | undefined>(undefined)
  // Adres: #sayfa ya da #sayfa/sekme (örn. #tanim/fiyat)
  const [[sayfa, alt], setYer] = useState<[Sayfa, string]>(() => {
    const [a, b = ''] = location.hash.slice(1).split('/')
    return [SAYFALAR.includes(a as Sayfa) ? (a as Sayfa) : 'siparis', b]
  })
  const setSayfa = (y: Sayfa, b = '') => setYer([y, b])
  useEffect(() => { // sayfanın içinden olmayan düğmeler (örn. cepten arama kutusu)
    const f = (e: Event) => setYer((e as CustomEvent<[Sayfa, string]>).detail)
    addEventListener('sayfaya-git', f); return () => removeEventListener('sayfaya-git', f)
  }, [])
  const setAlt = (b: string) => setYer([sayfa, b])
  const [sorunAcik, setSorunAcik] = useState(false)
  const [yedekAcik, setYedekAcik] = useState(false)
  const [komutAcik, setKomutAcik] = useState(false)
  const [molaAcik, setMolaAcik] = useState(false)
  const { liste: molalar } = useMolalar()
  const [bekleyenTalep, setBekleyenTalep] = useState(0)
  useEffect(() => {
    if (!oturum) return
    const say = () => sb.from('talep').select('id', { count: 'exact', head: true }).eq('durum', 'bekliyor').then(({ count }) => setBekleyenTalep(count ?? 0))
    say()
    const k = sb.channel('talep-sayac').on('postgres_changes', { event: '*', schema: 'public', table: 'talep' }, say).subscribe()
    return () => { sb.removeChannel(k) }
  }, [oturum])
  const [ben, setBen] = useState<Ben | null>(null)
  const ofis = !!ben && ben.rol !== 'plasiyer'
  useEffect(() => { if (ofis) { void cepAdresiGetir(); void hatArarGetir() } }, [ofis])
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
    sb.from('personel').select('rol, plasiyer_id, musteri_arama, depocu, depo_giris').eq('user_id', uid).maybeSingle().then(({ data }) => {
      setBen(data ?? { rol: '', plasiyer_id: null })
      if (data?.rol === 'plasiyer') setYer(([x]) => [x === 'depo' || x === 'gunsonu' ? x : 'plasiyer', ''])
    })
  }, [oturum?.user.id])
  const onayBekleyen = useMasrafOnay(ofis && !mobil).filter((x) => x.durum === 'bekliyor').length
  const sadecePlasiyer = ben?.rol === 'plasiyer'
  const [karanlik, temaDegistir] = useTema(!!ben && !sadecePlasiyer && !mobil)

  useEffect(() => { history.replaceState(null, '', `${location.pathname}${location.search}#${sayfa}${alt ? `/${alt}` : ''}`) }, [sayfa, alt])

  const kutular = useKutular(oturum && ben && !sadecePlasiyer && !mobil ? oturum.user.id : null, sayfa === 'siparis')

  // F2 her sayfadan Sipariş Al'ı açar, imleç müşteri aramaya gelir
  useTuslar(!!oturum && !!ben && !sadecePlasiyer && !mobil, { F2: () => { if (pencereVar()) return; setSayfa('siparis'); setTimeout(() => dispatchEvent(new Event('siparis-ara')), 60) } })

  if (oturum === undefined) return <div className="giris-sayfa" />
  if (!oturum) return <Giris />

  if (!ben) return <div className="giris-sayfa" />
  const webeGecebilir = UYGULAMA ? ben.rol === 'yonetici' : !sadecePlasiyer
  if (sadecePlasiyer || mobil || !webeGecebilir) return <Mobil ben={ben} bilgisayaraGec={webeGecebilir ? () => mobilSec(false) : undefined} />

  const kullanici = oturum.user.email?.split('@')[0] ?? ''
  return (
    <>
      <UstMenu sayfa={sayfa} alt={alt} git={setSayfa} yonetici={ben.rol === 'yonetici'} bekleyenTalep={bekleyenTalep} bekleyenMasraf={onayBekleyen} acikSiparis={kutular.liste.filter((k) => !k.bos).length} kullanici={kullanici}
        komut={() => setKomutAcik(true)} aramalar={<AramaListesi ac={(no, ad) => { kutular.kisiAc(no, ad); setSayfa('siparis') }} />} whatsapp={<WhatsappListesi ac={(y) => { kutular.kisiAc(y.numara, y.ad); setSayfa('siparis') }} />} mola={() => setMolaAcik(true)} molada={(molalar ?? []).filter(molada).length} islemler={[
          ...(sayfa === 'siparis' ? [[`Sipariş Al Görünümü: ${klasik ? 'Klasik' : 'Yeni'} (Değiştir)`, () => setKlasik((k) => !k)] as const] : []),
          [karanlik ? 'Aydınlık Mod' : 'Karanlık Mod', temaDegistir],
          ['Telefon Görünümü', () => mobilSec(true)],
          ...(ben.rol === 'yonetici' ? [['Yedek ve Kontrol', () => setYedekAcik(true)] as const] : []),
          ['Sorun Bildir', () => setSorunAcik(true)],
          ['Çıkış', () => { sb.auth.signOut() }],
        ]} />
      {sayfa === 'yonetim' && !sadecePlasiyer ? <SiparisYonetimi siparisAl={() => setSayfa('siparis')} />
        : sayfa === 'magaza' && !sadecePlasiyer ? <MagazaSatis />
        : sayfa === 'tahsilat' && !sadecePlasiyer ? <TahsilatYonetimi />
        : sayfa === 'borclu' && !sadecePlasiyer ? <BorcluListesi />
        : sayfa === 'emanet' && !sadecePlasiyer ? <EmanetListesi />
        : sayfa === 'ekstre' && !sadecePlasiyer ? <MusteriEkstresi />
        : sayfa === 'cariyas' && !sadecePlasiyer ? <CariYaslandirma />
        : sayfa === 'mustok' && !sadecePlasiyer ? <MusteriStok />
        : sayfa === 'fis' && !sadecePlasiyer ? <DepoFisleri yonetici={ben?.rol === 'yonetici'} acilis={alt === 'acilis'} setAlt={setAlt} />
        : sayfa === 'rapor' && !sadecePlasiyer ? <Raporlar yonetici={ben?.rol === 'yonetici'} alt={alt} setAlt={setAlt} />
        : sayfa === 'talep' && !sadecePlasiyer ? <Talepler />
        : sayfa === 'alis' && !sadecePlasiyer ? <AlisFaturalari yonetici={ben?.rol === 'yonetici'} />
        : sayfa === 'aktarim' && ben?.rol === 'yonetici' ? <CariAktarim />
        : sayfa === 'arniva' && ben?.rol === 'yonetici' ? <Arniva alt={alt} setAlt={setAlt} />
        : (sayfa === 'depolar' || sayfa === 'anadepo') && !sadecePlasiyer ? <Depolar key={alt} ilkGun={alt} />
        : sayfa === 'tup' && !sadecePlasiyer ? <TupHesabi />
        : sayfa === 'musteri' && !sadecePlasiyer ? <Musteriler yonetici={ben?.rol === 'yonetici'} />
        : sayfa === 'tanim' && alt === 'personel' && ben.rol === 'yonetici' ? <Kullanicilar />
        : sayfa === 'tanim' && !sadecePlasiyer ? <Tanimlar yonetici={ben?.rol === 'yonetici'} alt={alt} setAlt={setAlt} />
        : sayfa === 'gunsonu' ? <GunSonu plasiyerId={ben?.plasiyer_id ?? null} yonetici={ben?.rol === 'yonetici'} />
        : sadecePlasiyer && sayfa !== 'depo' ? <Plasiyer plasiyerId={ben!.plasiyer_id} yonetici={false} sayimaGit={() => setSayfa('depo')} gunSonuGit={() => setSayfa('gunsonu')} />
        : sayfa === 'plasiyer' ? <Plasiyer plasiyerId={ben?.plasiyer_id ?? null} yonetici={ben?.rol === 'yonetici'} sayimaGit={() => setSayfa('depo')} gunSonuGit={() => setSayfa('gunsonu')} />
        : sayfa === 'siparis' ? null : sayfa === 'pano' ? <div className="ana-duzen"><Pano /><div className="ana-sag"><GonderimHatalari /><TahsilatciKutusu /><SozKutusu bakiyeyeGit={() => setSayfa('borclu')} /></div></div> : sayfa === 'depo' ? <DepoSayfa key={alt} ilk={alt} /> : <Kasa key={alt} ilkGun={alt} tupHesabi={() => setSayfa('tup')} siparisler={() => setSayfa('yonetim')} />}
      {/* Başka sayfadayken de açık kalır: aramalar gelmeye devam eder, yarım siparişler silinmez */}
      <SiparisKutulari kutular={kutular} ekranda={sayfa === 'siparis'} klasik={klasik} sayfayaGit={() => setSayfa('siparis')} />
      <SaatiGelen />
      <MilangazBilgi />
      {molaAcik && <MolaPencere kapat={() => setMolaAcik(false)} />}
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
        <h2 style={{ fontSize: 18 }}>Sorun Bildir</h2>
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
    sb.storage.from('yedek').list('', { limit: 100, sortBy: { column: 'created_at', order: 'desc' } }).then(({ data, error }) => {
      if (error) setHata(hataMetni(error))
      else setDosyalar((data ?? []).map((d) => ({ name: d.name, boyut: Number(d.metadata?.size ?? 0) })))
    })
  }, [])
  const indir = async (ad: string) => {
    const { data, error } = await sb.storage.from('yedek').createSignedUrl(ad, 60, { download: true })
    if (error) setHata(hataMetni(error)); else location.href = data.signedUrl
  }
  const tarih = (ad: string) => ad.includes('-mava-') ? 'MAVA hareketleri' : ad.replace(/^kurkcu-yedek-(\d{4})-(\d{2})-(\d{2})(?:-(\d{2}))?.*$/, (_t, y, a, g, s) => `${g}.${a}.${y} · ${s ? `${s}:17` : 'gece'}`)
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yedekler">
        <h2 style={{ fontSize: 18 }}>Para Hesabı Kontrolü</h2>
        <ParaTesti />
        <h2 style={{ fontSize: 18 }}>Yedekler</h2>
        <DriveYedek />
        <p style={{ margin: 0, color: 'var(--soluk)', fontSize: 14 }}>Her gün 03:17, 13:17 ve 21:17'de tüm veriler yedeklenir. Gece yedekleri 30 gün, gündüz yedekleri 7 gün saklanır. Arada bir en yenisini indirip USB bellekte de saklayın. "MAVA hareketleri" dosyası yalnız yeni MAVA Excel'i yüklendiğinde değişir.</p>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {!dosyalar ? !hata && <p>Yükleniyor…</p> : dosyalar.length === 0 ? <p>Henüz yedek yok.</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflow: 'auto' }}>
            {dosyalar.map((d) => (
              <div key={d.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: '1px solid var(--cizgi2)' }}>
                <span><b>{tarih(d.name)}</b> <small style={{ color: 'var(--soluk)' }}>{(d.boyut / 1048576).toFixed(1)} MB</small></span>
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
