import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Sayfa } from '../App'
import { IleriDugme } from './IleriListe'

type Madde = { ad: string; sayfa: Sayfa; alt?: string; yonetici?: boolean }
type Grup = { ad: string; ikon: ReactNode; maddeler: Madde[] }

const ciz = (d: string) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>

// Gruplar MAVA'daki menüyle aynı; her gün açılan Günlük Kasa doğrudan menüde, tanımlar Kuruluş'ta
const GRUPLAR: Grup[] = [
  { ad: 'Kuruluş', ikon: ciz('M4 21V5h10v16M14 10h6v11M2 21h20M8 9h2M8 13h2M8 17h2'), maddeler: [
    { ad: 'Kullanıcılar', sayfa: 'tanim', alt: 'personel', yonetici: true },
    { ad: 'Semt Kullanıcı Tanımlama', sayfa: 'tanim', alt: 'semtpl' },
    { ad: 'Plasiyer ve Depolar', sayfa: 'tanim', alt: 'plasiyer' },
    { ad: 'Müşteri Grubu Tanımlama', sayfa: 'tanim', alt: 'mgrup' },
    { ad: 'Müşteri Grubu Fiyat Tanımlama', sayfa: 'tanim', alt: 'fiyat' },
    { ad: 'Masraf Kalemleri ve POS', sayfa: 'tanim', alt: 'diger' },
    { ad: 'Cep Telefonu Ayarı', sayfa: 'tanim', alt: 'cep' },
    { ad: 'MAVA Cari Aktarımı', sayfa: 'aktarim', yonetici: true },
  ] },
  { ad: 'Stok', ikon: ciz('M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8'), maddeler: [
    { ad: 'Stok Grubu', sayfa: 'tanim', alt: 'grup' },
    { ad: 'Stoklar', sayfa: 'tanim', alt: 'stok' },
    { ad: 'Alış Faturaları', sayfa: 'alis' },
  ] },
  { ad: 'Depo', ikon: ciz('M3 21V9l9-6 9 6v12M7 21v-8h10v8M7 17h10'), maddeler: [
    { ad: 'Depolar ve Ana Depo', sayfa: 'depolar' },
    { ad: 'Talepler', sayfa: 'talep' },
    { ad: 'Depo Fişleri', sayfa: 'fis' },
    { ad: 'Depo Açılış Fişi', sayfa: 'fis', alt: 'acilis' },
    { ad: 'Depo Sayımı', sayfa: 'depo' },
    { ad: 'Diğer Ürünlerin Stoğu', sayfa: 'depo', alt: 'diger' },
  ] },
  { ad: 'Sipariş', ikon: ciz('M3 4h2l2.5 12h11l2-8H6M9 20h.01M17 20h.01'), maddeler: [
    { ad: 'Sipariş Al', sayfa: 'siparis' },
    { ad: 'Müşteri Yönetimi', sayfa: 'musteri' },
    { ad: 'Sipariş Yönetimi', sayfa: 'yonetim' },
    { ad: 'Tahsilat Yönetimi', sayfa: 'tahsilat' },
    { ad: 'Müşteri Aramaları', sayfa: 'rapor', alt: 'arama' },
    { ad: 'Plasiyer Siparişleri', sayfa: 'plasiyer' },
  ] },
  { ad: 'Raporlar', ikon: ciz('M4 20V10M10 20V4M16 20v-7M22 20H2'), maddeler: [
    { ad: 'Günlük Tüp Hesabı', sayfa: 'tup' },
    { ad: 'Tahsilat Raporları', sayfa: 'rapor', alt: 'tahsilat' },
    { ad: 'Yönetim Raporu', sayfa: 'rapor', alt: 'yonetim' },
    { ad: 'Stok Satış Raporu', sayfa: 'rapor', alt: 'satis' },
    { ad: 'Müşteri Bakiyesi', sayfa: 'borclu' },
    { ad: 'Personel Raporu', sayfa: 'rapor', alt: 'personel' },
  ] },
]
const ILK_SEKME: Partial<Record<Sayfa, string>> = { tanim: 'stok', rapor: 'yonetim' }

export default function UstMenu({ sayfa, alt, git, yonetici, bekleyenTalep, acikSiparis, kullanici, komut, whatsapp, mola, molada, islemler }: {
  sayfa: Sayfa; alt: string; git: (s: Sayfa, alt?: string) => void; yonetici: boolean; bekleyenTalep: number; acikSiparis: number; kullanici: string
  komut: () => void; whatsapp: ReactNode; mola: () => void; molada: number; islemler: (readonly [string, () => void])[]
}) {
  const [acik, setAcik] = useState('')
  const kok = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!acik) return
    const disari = (e: PointerEvent) => { if (!kok.current?.contains(e.target as Node)) setAcik('') }
    // Esc menüyü kapatsın ama Sipariş Al'daki siparişi silmesin
    const tus = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAcik('') } }
    addEventListener('pointerdown', disari); addEventListener('keydown', tus, true)
    return () => { removeEventListener('pointerdown', disari); removeEventListener('keydown', tus, true) }
  }, [acik])
  const burada = (m: Madde) => m.sayfa === sayfa && (m.alt ?? '') === (alt || ILK_SEKME[sayfa] || '')
  const grupDugme = (ad: string, icerik: ReactNode, secili = false) => (
    <button className={`${secili ? 'acik' : ''} ${acik === ad ? 'basili' : ''}`} aria-expanded={acik === ad} onClick={() => setAcik(acik === ad ? '' : ad)} onMouseEnter={() => acik && setAcik(ad)}>{icerik}</button>
  )
  return (
    <header className="ust" ref={kok}>
      <div className="logo"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="Kürkçü Ticaret" /></div>
      <nav className="menu">
        <button className={sayfa === 'pano' ? 'acik' : ''} onClick={() => { git('pano'); setAcik('') }}>{ciz('M3 11l9-8 9 8M5 9v12h5v-6h4v6h5V9')}<span>Anasayfa</span></button>
        {GRUPLAR.map((g) => (
          <div key={g.ad} className="menu-grup">
            {grupDugme(g.ad, <>{g.ikon}<span>{g.ad} ▾{g.ad === 'Depo' && bekleyenTalep > 0 && <i className="menu-sayi">{bekleyenTalep}</i>}{g.ad === 'Sipariş' && acikSiparis > 0 && sayfa !== 'siparis' && <i className="menu-sayi">{acikSiparis}</i>}</span></>, g.maddeler.some(burada))}
            {acik === g.ad && <div className="menu-liste">{g.maddeler.filter((m) => !m.yonetici || yonetici).map((m) => (
              <button key={m.ad} className={burada(m) ? 'acik' : ''} onClick={() => { git(m.sayfa, m.alt); setAcik('') }}>{m.ad}{m.sayfa === 'talep' && bekleyenTalep > 0 && <i className="menu-sayi">{bekleyenTalep}</i>}</button>
            ))}</div>}
          </div>
        ))}
        <button className={sayfa === 'magaza' ? 'acik' : ''} onClick={() => { git('magaza'); setAcik('') }}>{ciz('M4 9l1-5h14l1 5M4 9v11h16V9M4 9h16M9 20v-6h6v6')}<span>Mağaza Satış</span></button>
        <button className={sayfa === 'kasa' ? 'acik' : ''} onClick={() => { git('kasa'); setAcik('') }}>{ciz('M3 7h18v12H3zM3 11h18M7 15h4')}<span>Günlük Kasa</span></button>
      </nav>
      <nav className="menu menu-sag">
        <button onClick={() => { komut(); setAcik('') }} title="Yazarak sipariş ver">{ciz('M13 2L4 14h7l-1 8 9-12h-7z')}<span>Komutla sipariş</span></button>
        <IleriDugme ikon={ciz('M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l3 2M5 3L2 6M19 3l3 3')} tikla={() => setAcik('')} />
        {whatsapp}
        <button onClick={() => { mola(); setAcik('') }} title="Plasiyeri yemeğe çıkar">{ciz('M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 1-3 4-3 7h3zM17 3v18')}<span>Yemek molası{molada ? ` (${molada})` : ''}</span></button>
        <div className="menu-grup">
          {grupDugme('kullanici', <>{ciz('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6')}<span>{kullanici} ▾</span></>)}
          {acik === 'kullanici' && <div className="menu-liste saga">{islemler.map(([ad, yap]) => <button key={ad} onClick={() => { setAcik(''); yap() }}>{ad}</button>)}</div>}
        </div>
      </nav>
    </header>
  )
}
