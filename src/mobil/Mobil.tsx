import { useGunaydin } from '../lib/gunaydin'
import { useCallback, useEffect, useState } from 'react'
import { sb, sorunBildir } from '../lib/supabase'
import { hataMetni } from '../lib/format'
import { Ikon, type IkonAd } from './ikonlar'
import { GelenSiparisler, TeslimEdilenler, Tahsilatlar, KasaRaporu, HesapEkstresi, MobilSiparisAl, TalepEkrani } from './ekranlar'
import MerkezMesaji from './MerkezMesaji'
import YemekMolasi from './YemekMolasi'
import DepoSayfa from '../pages/Depo'
import { MERKEZ_DEPO } from '../lib/merkez'
import DepoRapor from '../components/DepoRapor'
import { eskiTaslaklariAt, kuyrukGonder } from '../lib/depoKuyruk'
import { useYeniKayitUyarisi, useBildirimIzni } from '../lib/bildirim'
import { usePushBildirim } from '../lib/push'
import Bekleyenler from './Bekleyenler'
import { useIsler, sonHali } from '../lib/gonder'
import TahsilatListesi from './TahsilatListesi'
import GununTablosu from './GununTablosu'
import GelenAramaPencere from './GelenArama'
import { aramaEklentisiVar } from '../lib/cepHat'
import { geriTusu } from './geri'
import { siparisIzle } from '../lib/canli'
import './mobil.css'

export type Ekran = 'menu' | 'gelen' | 'teslim' | 'tahsilat' | 'kasa' | 'zrapor' | 'depo' | 'ekstre' | 'siparis' | 'talep' | 'liste' | 'depoyon' | 'tablo'
type Ben = { rol: string; plasiyer_id: number | null; musteri_arama?: boolean; depocu?: boolean; depo_giris?: boolean }
// Yönetici Kullanıcılar sayfasından ekstre yetkisini açmadıysa bu ekran çıkmaz; Sipariş Al her plasiyerde vardır
const ARAMALI: Ekran[] = ['ekstre']

const MENU: { ekran: Ekran; ad: string; ikon: IkonAd }[] = [
  { ekran: 'gelen', ad: 'Gelen Siparişler', ikon: 'saat' },
  { ekran: 'teslim', ad: 'Teslim Edilenler', ikon: 'tik' },
  { ekran: 'siparis', ad: 'Sipariş Al', ikon: 'arti' },
  { ekran: 'liste', ad: 'Tahsilat Listesi', ikon: 'belge' },
  { ekran: 'tahsilat', ad: 'Tahsilat', ikon: 'para' },
  { ekran: 'kasa', ad: 'Kasa Raporu · Masraf', ikon: 'grafik' },
  { ekran: 'depo', ad: 'Depo Sayımı', ikon: 'kutu' },
  { ekran: 'depoyon', ad: 'Depo Yönetim', ikon: 'kutu' },
  { ekran: 'talep', ad: 'Talep Fişi (eksik ürün)', ikon: 'kutu' },
  { ekran: 'ekstre', ad: 'Hesap Ekstresi', ikon: 'belge' },
  { ekran: 'tablo', ad: 'Günün Tablosu', ikon: 'grafik' },
]

// Tahsilatçının uygulaması: sipariş ve depo işi yok, yalnız bu ekranlar bu sırayla
const TAHSILATCI: Ekran[] = ['liste', 'tahsilat', 'ekstre', 'kasa']
const TUR = 'tahsilatci_mi' // bağlantı yokken de doğru menü açılsın diye telefonda durur

// Eski 'Gün Sonu' adresi Kasa Raporu'nu açar
const mEkran = () => { const e = location.hash.slice(3); return (e === 'gunsonu' ? 'kasa' : e) as Ekran }

// Ana menüdeki sayılar: bekleyen siparişler ve bugün teslim edilenler. Liste ekranlarıyla aynı kaynaktan sayılır;
// sipariş gelince ya da teslim edilince kendiliğinden güncellenir (sayfa yenilenmez). Bağlantı yokken son bilinen sayı kalır.
function useMenuSayilari(plasiyer: number | null, acik: boolean) {
  const [s, setS] = useState<{ gelen: number | null; teslim: number | null }>({ gelen: null, teslim: null })
  const { isler } = useIsler()
  const gidecek = isler.map((x) => Number(x.p.siparis_id)).filter(Boolean).join(',')
  const yukle = useCallback(async () => {
    let g = sb.from('plasiyer_siparisleri').select('id').in('durum', ['yeni'])
    let t = sb.from('plasiyer_siparisleri').select('id', { count: 'exact', head: true }).eq('durum', 'teslim').neq('tip', 'ariza')
    if (plasiyer) { g = g.eq('plasiyer_id', plasiyer); t = t.eq('plasiyer_id', plasiyer) }
    const [a, b] = await Promise.all([g, t])
    const bekleyen = new Set(gidecek ? gidecek.split(',').map(Number) : [])
    const eldeki = a.error ? sonHali<{ id: number }[]>(`siparis:${plasiyer ?? 0}`) : a.data
    setS({ gelen: eldeki ? eldeki.filter((x) => !bekleyen.has(x.id)).length : null, teslim: b.error ? null : b.count ?? 0 })
  }, [plasiyer, gidecek])
  useEffect(() => {
    if (!acik) return
    void yukle()
    const birak = siparisIzle({ ilgili: (o) => !plasiyer || o.plasiyer === plasiyer || o.plasiyer == null, yenile: () => void yukle() })
    addEventListener('is-gitti', yukle)
    return () => { birak(); removeEventListener('is-gitti', yukle) }
  }, [acik, yukle, plasiyer])
  return s
}

export default function Mobil({ ben, bilgisayaraGec }: { ben: Ben; bilgisayaraGec?: () => void }) {
  const plasiyerMi = ben.rol === 'plasiyer', aramaYok = plasiyerMi && !ben.musteri_arama
  // Kendi hesabı olan kullanıcı (plasiyer ya da dükkân) sadece onu görür; listeden seçme yöneticide kalır
  const tekHesap = plasiyerMi || (ben.rol !== 'yonetici' && !!ben.plasiyer_id)
  const [ekran, setEkran] = useState<Ekran>(() => (location.hash.startsWith('#m-') ? mEkran() : 'menu'))
  const [plasiyer, setPlasiyer] = useState<number | null>(() => ben.plasiyer_id ?? (Number(localStorage.getItem('plasiyer_ekrani')) || null))
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string; talep_verir: boolean; depo?: { id: number; ad: string }[] }[]>([])
  const [benimAdim, setBenimAdim] = useState('')
  const [tahsilatci, setTahsilatci] = useState<boolean | null>(() => (plasiyerMi && localStorage.getItem(`${TUR}:${ben.plasiyer_id}`) === '1' ? true : null)) // null: henüz bilinmiyor

  useEffect(() => {
    sb.from('plasiyer').select('id, ad, talep_verir, depo:kendi_depo(id, ad)').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => {
      setPlasiyerler((data ?? []) as unknown as typeof plasiyerler)
    })
    if (ben.plasiyer_id) sb.from('plasiyer').select('ad, tur').eq('id', ben.plasiyer_id).maybeSingle().then(({ data }) => { if (!data) return
      const t = plasiyerMi && data.tur === 'tahsilatci'
      setBenimAdim(data.ad ?? ''); setTahsilatci(t); localStorage.setItem(`${TUR}:${ben.plasiyer_id}`, t ? '1' : '0')
    })
  }, [ben.plasiyer_id, plasiyerMi])
  useEffect(() => { if (plasiyer && !tekHesap) localStorage.setItem('plasiyer_ekrani', String(plasiyer)) }, [plasiyer, tekHesap])

  // Bağlantı yokken bekleyen depo raporu, uygulama açıkken kendiliğinden gönderilir
  useEffect(() => {
    const f = () => void sb.auth.getSession().then(({ data }) => { if (data.session) return kuyrukGonder(data.session.user.id) })
    eskiTaslaklariAt(); f(); const t = setInterval(f, 60000); addEventListener('online', f)
    return () => { clearInterval(t); removeEventListener('online', f) }
  }, [])

  // Telefonun geri tuşu ana menüye döner
  useEffect(() => {
    const geri = () => setEkran(location.hash.startsWith('#m-') ? mEkran() : 'menu')
    addEventListener('popstate', geri)
    window.__geri = geriTusu
    return () => { removeEventListener('popstate', geri); delete window.__geri }
  }, [])
  const ac = (e: Ekran) => { history.pushState(null, '', `${location.pathname}#m-${e}`); setEkran(e) }
  const menuyeDon = () => { if (location.hash.startsWith('#m-')) history.back(); else setEkran('menu') }

  const bekleyen = useIsler().isler.length
  const [sorunAcik, setSorunAcik] = useState(false)
  const [aramaAcik, setAramaAcik] = useState(false)
  useYeniKayitUyarisi(plasiyer)
  usePushBildirim(plasiyer, () => ac('gelen'))
  useGunaydin(plasiyerMi ? ben.plasiyer_id : null)
  const { izin, iste } = useBildirimIzni()
  useEffect(() => { if (izin === 'default') void iste() }, [izin]) // eslint-disable-line react-hooks/exhaustive-deps
  const depocu = plasiyerMi && !!ben.depocu
  const baslik = ekran === 'zrapor' ? 'Z Raporu' : MENU.find((m) => m.ekran === ekran)?.ad ?? ''
  const secili = plasiyerler.find((p) => p.id === plasiyer), plAd = secili?.ad
  const depoVar = !plasiyerMi || (!!secili && secili.depo?.[0]?.id !== MERKEZ_DEPO)

  const sayilar = useMenuSayilari(plasiyer, ekran === 'menu' && tahsilatci !== true)
  const menu = (tahsilatci ? TAHSILATCI.map((e) => MENU.find((m) => m.ekran === e)!) : MENU.filter((m) => m.ekran !== 'liste' && (m.ekran !== 'depo' || (plasiyerMi && depoVar)) && (m.ekran !== 'depoyon' || !plasiyerMi || depocu) && (m.ekran !== 'talep' || secili?.talep_verir))).filter((m) => !aramaYok || !ARAMALI.includes(m.ekran))

  if (ekran === 'menu' || (tahsilatci && ekran !== 'zrapor' && !TAHSILATCI.includes(ekran)) || (aramaYok && ARAMALI.includes(ekran))) {
    const cikis = () => confirm(bekleyen ? `${bekleyen} kayıt daha gönderilmedi. Çıkarsanız, aynı hesapla yeniden girene kadar gitmez. Yine de çıkılsın mı?` : 'Hesabınızdan çıkılsın mı? Yeniden girmek için şifreniz gerekir.') && void sb.auth.signOut()
    return (
      <div className="m-ana">
        <div className="m-bas">
          {tekHesap ? <div className="m-kim">{benimAdim}</div> : (
            <select className="m-kim-sec" value={plasiyer ?? ''} onChange={(e) => setPlasiyer(Number(e.target.value) || null)} aria-label="Plasiyer">
              <option value="">Tüm plasiyerler</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
            </select>
          )}
          {plasiyerMi && plasiyer && tahsilatci === false && <YemekMolasi key={plasiyer} plasiyer={plasiyer} />}
          <button className="m-kose sag" aria-label="Çıkış" onClick={cikis}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3H5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9" /></svg>
            <span>Çıkış</span>
          </button>
        </div>
        <div className="m-logo"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="Kürkçü Ticaret" /></div>
        <MerkezMesaji plasiyer={ben.plasiyer_id} />
        <Bekleyenler />
        <nav className={`m-menu${tahsilatci ? ' az' : menu.length > 6 ? ' cok' : ''}`}>
          {menu.map((m) => {
            const sayi = m.ekran === 'gelen' ? sayilar.gelen : m.ekran === 'teslim' ? sayilar.teslim : null
            return (
              <button key={m.ekran} className={m.ekran === 'gelen' ? 'ilk' : undefined} onClick={() => ac(m.ekran)}>
                <span className="m-ikon"><Ikon ad={m.ikon} boyut={26} /></span>
                <span className="m-menu-ad">{m.ad}</span>
                {sayi != null && <span className={m.ekran === 'gelen' ? 'm-rozet' : 'm-sayi'} aria-label={`${sayi} kayıt`}>{sayi}</span>}
                <svg className="m-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
              </button>
            )
          })}
        </nav>
        {izin === 'denied' && <div className="m-uyari kirmizi" style={{ width: 'min(100%, 420px)', fontSize: 14 }}>Bildirim izni kapalı. Telefonun Ayarlar → Uygulamalar → Kürkçü Ticaret → Bildirimler'den açın.</div>}
        <div className="m-alt-linkler">
          {bilgisayaraGec && <button onClick={bilgisayaraGec}>Bilgisayar görünümü</button>}
          {!plasiyerMi && aramaEklentisiVar() && <button onClick={() => setAramaAcik(true)}>Telefon bağlantısı</button>}
          <button onClick={() => setSorunAcik(true)}>Sorun bildir</button>
        </div>
        {aramaAcik && <GelenAramaPencere kapat={() => setAramaAcik(false)} />}
        {sorunAcik && <MobilSorun kapat={() => setSorunAcik(false)} />}
      </div>
    )
  }

  const plasiyerGerekli = ['kasa', 'zrapor'].includes(ekran) && !plasiyer
  return (
    <div className="m-sayfa">
      <header className="m-ust">
        <button onClick={menuyeDon} aria-label="Ana menü"><Ikon ad="geri" /></button>
        <h1>{baslik}</h1>
        <span className="m-ust-sag">{tekHesap ? '' : plAd ?? 'Tümü'}</span>
      </header>
      <div className="m-icerik">
        <MerkezMesaji plasiyer={ben.plasiyer_id} />
        <Bekleyenler />
        {plasiyerGerekli ? <p className="m-bos">Bu ekran için ana menüden bir plasiyer seçin.</p>
          : ekran === 'gelen' ? <GelenSiparisler plasiyer={plasiyer} />
          : ekran === 'teslim' ? <TeslimEdilenler plasiyer={plasiyer} />
          : ekran === 'liste' ? <TahsilatListesi />
          : ekran === 'tahsilat' ? <Tahsilatlar plasiyer={plasiyer} cekYok={plasiyerMi && tahsilatci !== true} />
          : ekran === 'kasa' || ekran === 'zrapor' ? <KasaRaporu degistirir={!plasiyerMi} plasiyer={plasiyer!} z={ekran === 'zrapor'} zAc={() => ac('zrapor')} zKapat={menuyeDon} />
          : ekran === 'depoyon' ? (!plasiyerMi ? <DepoSayfa /> : depocu ? <DepoSayfa depocu={{ giris: !!ben.depo_giris }} /> : <p className="m-bos">Bu ekran için yetkiniz yok.</p>)
          : ekran === 'depo' ? (!plasiyerMi ? <DepoSayfa /> : !secili ? null : !depoVar ? <p className="m-bos">Bu hesapta depo sayımı yok.</p> : secili.depo?.[0] ? <DepoRapor kilitli key={secili.depo[0].id} depo={secili.depo[0]} kisi={secili.ad} plasiyer={plasiyer} /> : <p className="m-bos">Bu hesap için depo seçilmemiş. Depoyu yönetici Kullanıcılar sayfasından seçer.</p>)
          : ekran === 'tablo' ? <GununTablosu plasiyer={plasiyer} />
          : ekran === 'ekstre' ? <HesapEkstresi />
          : ekran === 'talep' ? (plasiyer ? <TalepEkrani plasiyer={plasiyer} degistirir={!plasiyerMi} /> : <p className="m-bos">Ana menüden plasiyer seçin.</p>)
          : ekran === 'siparis' ? <MobilSiparisAl sinirli={plasiyerMi} plasiyer={plasiyer} bitti={() => ac('gelen')} />
          : null}
      </div>
    </div>
  )
}

function MobilSorun({ kapat }: { kapat: () => void }) {
  const [metin, setMetin] = useState('')
  const [durum, setDurum] = useState('')
  const gonder = async () => {
    if (metin.trim().length < 3) { setDurum('Ne olduğunu kısaca yazın.'); return }
    setDurum('gonderiliyor')
    try { await sorunBildir('telefon', metin); setDurum('tamam') } catch (e) { setDurum(hataMetni(e)) }
  }
  return (
    <div className="m-perde" onClick={kapat}>
      <div className="m-kart-alt" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Sorun bildir">
        <b style={{ fontSize: 18 }}>Sorun bildir</b>
        {durum === 'tamam' ? <>
          <div className="m-uyari yesil">Kaydedildi, en kısa sürede bakılacak.</div>
          <button className="m-dugme-buyuk" onClick={kapat}>Tamam</button>
        </> : <>
          <textarea className="m-secim" rows={4} value={metin} onChange={(e) => setMetin(e.target.value)} autoFocus placeholder="Örn. Teslim et'e bastım, hata verdi" />
          {durum && durum !== 'gonderiliyor' && <div className="m-uyari kirmizi">{durum}</div>}
          <button className="m-dugme-buyuk" disabled={durum === 'gonderiliyor'} onClick={gonder}>Gönder</button>
          <button className="m-dugme-ince" onClick={kapat}>Vazgeç</button>
        </>}
      </div>
    </div>
  )
}
