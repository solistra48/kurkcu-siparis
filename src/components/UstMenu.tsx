import { Logo } from './Logo'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Sayfa } from '../App'
import { GRUPLAR, ILK_SEKME, type Madde } from '../lib/yetki'
import { IleriDugme } from './IleriListe'


const ciz = (d: string) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>

const IKON: Record<string, ReactNode> = {
  'Kuruluş': ciz('M4 21V5h10v16M14 10h6v11M2 21h20M8 9h2M8 13h2M8 17h2'),
  'Stok': ciz('M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8'),
  'Depo': ciz('M3 21V9l9-6 9 6v12M7 21v-8h10v8M7 17h10'),
  'Sipariş': ciz('M3 4h2l2.5 12h11l2-8H6M9 20h.01M17 20h.01'),
  'Raporlar': ciz('M4 20V10M10 20V4M16 20v-7M22 20H2'),
}

export default function UstMenu({ sayfa, alt, git, yonetici, bekleyenTalep, bekleyenMasraf, acikSiparis, kullanici, komut, aramalar, whatsapp, mola, molada, islemler, karanlik, tema }: {
  sayfa: Sayfa; alt: string; git: (s: Sayfa, alt?: string) => void; yonetici: boolean; bekleyenTalep: number; bekleyenMasraf: number; acikSiparis: number; kullanici: string
  komut: () => void; aramalar: ReactNode; whatsapp: ReactNode; mola: () => void; molada: number; karanlik: boolean; tema: () => void; islemler: (readonly [string, () => void])[]
}) {
  const [acik, setAcik] = useState('')
  const gruplar = GRUPLAR.map((g) => ({ ...g, maddeler: g.maddeler.filter((m) => !m.yonetici || yonetici) }))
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
      <div className="logo"><Logo /></div>
      <nav className="menu">
        <button className={sayfa === 'pano' ? 'acik' : ''} onClick={() => { git('pano'); setAcik('') }}>{ciz('M3 11l9-8 9 8M5 9v12h5v-6h4v6h5V9')}<span>Anasayfa{bekleyenMasraf > 0 && <i className="menu-sayi" title="Onay bekleyen masraf">{bekleyenMasraf}</i>}</span></button>
        {gruplar.map((g) => (
          <div key={g.ad} className="menu-grup">
            {grupDugme(g.ad, <>{IKON[g.ad]}<span>{g.ad} ▾{g.ad === 'Depo' && bekleyenTalep > 0 && <i className="menu-sayi">{bekleyenTalep}</i>}{g.ad === 'Sipariş' && acikSiparis > 0 && sayfa !== 'siparis' && <i className="menu-sayi">{acikSiparis}</i>}</span></>, g.maddeler.some(burada))}
            {acik === g.ad && <div className="menu-liste">{g.maddeler.map((m) => (
              <button key={m.ad} className={burada(m) ? 'acik' : ''} onClick={() => { git(m.sayfa, m.alt); setAcik('') }}>{m.ad}{m.sayfa === 'talep' && bekleyenTalep > 0 && <i className="menu-sayi">{bekleyenTalep}</i>}</button>
            ))}</div>}
          </div>
        ))}
        <button className={sayfa === 'magaza' ? 'acik' : ''} onClick={() => { git('magaza'); setAcik('') }}>{ciz('M4 9l1-5h14l1 5M4 9v11h16V9M4 9h16M9 20v-6h6v6')}<span>Mağaza Satış</span></button>
        <button className={sayfa === 'kasa' ? 'acik' : ''} onClick={() => { git('kasa'); setAcik('') }}>{ciz('M3 7h18v12H3zM3 11h18M7 15h4')}<span>Günlük Kasa</span></button>
      </nav>
      <i className="menu-ayrac" aria-hidden="true" />
      <nav className="menu menu-sag">
        {yonetici && <button className={sayfa === 'arniva' ? 'acik' : ''} onClick={() => { git('arniva'); setAcik('') }} title="Siparişleri ve tahsilatları Arniva'ya aktar">{ciz('M4 12h12M12 6l6 6-6 6M20 4v16')}<span>Arniva</span></button>}
        <button onClick={() => { komut(); setAcik('') }} title="Yazarak sipariş ver">{ciz('M13 2L4 14h7l-1 8 9-12h-7z')}<span>Komutla Sipariş</span></button>
        <IleriDugme ikon={ciz('M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l3 2M5 3L2 6M19 3l3 3')} tikla={() => setAcik('')} />
        {aramalar}
        {whatsapp}
        <button onClick={() => { mola(); setAcik('') }} title="Plasiyeri yemeğe çıkar">{ciz('M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 1-3 4-3 7h3zM17 3v18')}<span>Yemek Molası{molada ? ` (${molada})` : ''}</span></button>
        <button onClick={() => { tema(); setAcik('') }} title={karanlik ? 'Aydınlık moda geç' : 'Karanlık moda geç'} aria-label={karanlik ? 'Aydınlık moda geç' : 'Karanlık moda geç'}>{ciz(karanlik ? 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5' : 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z')}<span className="tema-ad">{karanlik ? 'Aydınlık' : 'Karanlık'}</span></button>
        <div className="menu-grup">
          {grupDugme('kullanici', <>{ciz('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6')}<span>{kullanici} ▾</span></>)}
          {acik === 'kullanici' && <div className="menu-liste saga">{islemler.map(([ad, yap]) => <button key={ad} onClick={() => { setAcik(''); yap() }}>{ad}</button>)}</div>}
        </div>
      </nav>
    </header>
  )
}
