import { useEffect, useState } from 'react'
import { sb } from '../lib/supabase'
import { Ikon, type IkonAd } from './ikonlar'
import { GelenSiparisler, TeslimEdilenler, Tahsilatlar, KasaRaporu, HesapEkstresi, MobilSiparisAl, TahsilatListesi } from './ekranlar'
import GunSonu from '../pages/GunSonu'
import DepoSayfa from '../pages/Depo'
import './mobil.css'

export type Ekran = 'menu' | 'gelen' | 'teslim' | 'tahsilat' | 'kasa' | 'gunsonu' | 'depo' | 'ekstre' | 'siparis' | 'borclu'
type Ben = { rol: string; plasiyer_id: number | null }

const MENU: { ekran: Ekran; ad: string; ikon: IkonAd }[] = [
  { ekran: 'gelen', ad: 'Gelen Siparişler', ikon: 'saat' },
  { ekran: 'teslim', ad: 'Teslim Edilenler', ikon: 'tik' },
  { ekran: 'tahsilat', ad: 'Tahsilat', ikon: 'para' },
  { ekran: 'borclu', ad: 'Tahsilat Listesi (borçlular)', ikon: 'belge' },
  { ekran: 'kasa', ad: 'Kasa Raporu', ikon: 'grafik' },
  { ekran: 'gunsonu', ad: 'Gün Sonu (POS · Masraf)', ikon: 'fis' },
  { ekran: 'depo', ad: 'Depo Sayımı', ikon: 'kutu' },
  { ekran: 'ekstre', ad: 'Hesap Ekstresi', ikon: 'belge' },
  { ekran: 'siparis', ad: 'Sipariş Al', ikon: 'arti' },
]

export default function Mobil({ ben, bilgisayaraGec }: { ben: Ben; bilgisayaraGec?: () => void }) {
  const plasiyerMi = ben.rol === 'plasiyer'
  const [ekran, setEkran] = useState<Ekran>(() => (location.hash.startsWith('#m-') ? (location.hash.slice(3) as Ekran) : 'menu'))
  const [plasiyer, setPlasiyer] = useState<number | null>(() => ben.plasiyer_id ?? (Number(localStorage.getItem('plasiyer_ekrani')) || null))
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [benimAdim, setBenimAdim] = useState('')

  useEffect(() => {
    sb.from('plasiyer').select('id, ad').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => {
      setPlasiyerler(data ?? [])
      if (ben.plasiyer_id) setBenimAdim(data?.find((p) => p.id === ben.plasiyer_id)?.ad ?? '')
    })
  }, [ben.plasiyer_id])
  useEffect(() => { if (plasiyer && !plasiyerMi) localStorage.setItem('plasiyer_ekrani', String(plasiyer)) }, [plasiyer, plasiyerMi])

  // Telefonun geri tuşu ana menüye döner
  useEffect(() => {
    const geri = () => setEkran(location.hash.startsWith('#m-') ? (location.hash.slice(3) as Ekran) : 'menu')
    addEventListener('popstate', geri)
    return () => removeEventListener('popstate', geri)
  }, [])
  const ac = (e: Ekran) => { history.pushState(null, '', `${location.pathname}#m-${e}`); setEkran(e) }
  const menuyeDon = () => { if (location.hash.startsWith('#m-')) history.back(); else setEkran('menu') }

  const baslik = MENU.find((m) => m.ekran === ekran)?.ad ?? ''
  const plAd = plasiyerler.find((p) => p.id === plasiyer)?.ad

  if (ekran === 'menu') {
    return (
      <div className="m-ana">
        <div className="m-logo"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="Kürkçü Ticaret" /></div>
        {plasiyerMi ? <div className="m-kim">{benimAdim}</div> : (
          <select className="m-kim-sec" value={plasiyer ?? ''} onChange={(e) => setPlasiyer(Number(e.target.value) || null)} aria-label="Plasiyer">
            <option value="">Tüm plasiyerler</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
          </select>
        )}
        <nav className="m-menu">
          {MENU.map((m) => (
            <button key={m.ekran} onClick={() => ac(m.ekran)}>
              <span className="m-ikon"><Ikon ad={m.ikon} /></span>{m.ad}
            </button>
          ))}
        </nav>
        <div className="m-alt-linkler">
          {bilgisayaraGec && <button onClick={bilgisayaraGec}>Bilgisayar görünümü</button>}
          <button onClick={() => sb.auth.signOut()}>Çıkış</button>
        </div>
      </div>
    )
  }

  const plasiyerGerekli = ['kasa', 'gunsonu'].includes(ekran) && !plasiyer
  return (
    <div className="m-sayfa">
      <header className="m-ust">
        <button onClick={menuyeDon} aria-label="Ana menü"><Ikon ad="geri" /></button>
        <h1>{baslik}</h1>
        <span className="m-ust-sag">{plasiyerMi ? '' : plAd ?? 'Tümü'}</span>
      </header>
      <div className="m-icerik">
        {plasiyerGerekli ? <p className="m-bos">Bu ekran için ana menüden bir plasiyer seçin.</p>
          : ekran === 'gelen' ? <GelenSiparisler plasiyer={plasiyer} />
          : ekran === 'teslim' ? <TeslimEdilenler plasiyer={plasiyer} />
          : ekran === 'tahsilat' ? <Tahsilatlar plasiyer={plasiyer} />
          : ekran === 'kasa' ? <KasaRaporu plasiyer={plasiyer!} />
          : ekran === 'gunsonu' ? <GunSonu plasiyerId={plasiyer} yonetici={false} />
          : ekran === 'depo' ? <DepoSayfa />
          : ekran === 'ekstre' ? <HesapEkstresi />
          : ekran === 'borclu' ? <TahsilatListesi plasiyer={plasiyer} />
          : ekran === 'siparis' ? <MobilSiparisAl plasiyer={plasiyer} bitti={() => ac('gelen')} />
          : null}
      </div>
    </div>
  )
}
