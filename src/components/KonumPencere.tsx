import { useEffect, useRef, useState } from 'react'
import { oku, yaz } from '../lib/depoKuyruk'
import { sigdir, surukle, type Cerceve } from '../lib/konum'
import { haritaGom, haritaSayfasi, konumTuru } from '../lib/yolTarifi'
import type { Adres } from '../lib/useSiparis'
import './konum.css'

const KENARLAR = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const TUR = { kayitli: ['Kayıtlı konum', 'yesil'], sokak: ['Adresten bulundu', 'mavi'], bina: ['Bina adından · yaklaşık', 'turuncu'], yaklasik: ['Yaklaşık', 'turuncu'] } as const
const ilkYer = (): Cerceve => ({ w: 460, h: 380, x: innerWidth - 480, y: innerHeight - 485 })

// Adresi haritada gösteren pencere: başlığından taşınır, bütün kenar ve köşelerinden büyütülür; arkada sipariş yazılmaya devam eder
export default function KonumPencere({ adres, musteriVar, adresSor, sec, kapat }: { adres: Adres | null; musteriVar: boolean; adresSor: boolean; sec: () => void; kapat: () => void }) {
  const [c, setC] = useState(() => sigdir(oku<Cerceve>('konumYer') ?? ilkYer(), innerWidth, innerHeight))
  const [tam, setTam] = useState(false)
  const [uydu, setUydu] = useState(() => oku<boolean>('konumUydu') ?? false)
  const [tutuyor, setTutuyor] = useState(false)
  const bas = useRef<{ yon: string; x: number; y: number; c: Cerceve } | null>(null)
  const cerceve = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const f = () => setC((x) => sigdir(x, innerWidth, innerHeight))
    addEventListener('resize', f); return () => removeEventListener('resize', f)
  }, [])
  const tut = (yon: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button || (tam && yon === 'tasi') || (e.target as HTMLElement).closest('button, a')) return
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId)
      bas.current = { yon, x: e.clientX, y: e.clientY, c }; setTutuyor(true)
    },
    onPointerMove: (e: React.PointerEvent) => { const b = bas.current; if (b) setC(surukle(b.c, b.yon, e.clientX - b.x, e.clientY - b.y, innerWidth, innerHeight)) },
    onLostPointerCapture: () => { if (!bas.current) return; bas.current = null; setTutuyor(false); yaz('konumYer', c) },
  })
  // Haritaya tıklayınca klavye haritada kalmasın: fare haritadan çıkar çıkmaz F2, F9 gibi kısayollar yine siparişte çalışır
  useEffect(() => {
    const f = () => { if (cerceve.current && document.activeElement === cerceve.current) { cerceve.current.blur(); window.focus() } }
    addEventListener('pointermove', f, true); return () => removeEventListener('pointermove', f, true)
  }, [])
  const yer = adres && { enlem: adres.enlem, boylam: adres.boylam, adres: adres.metin, mahalle: adres.mahalle?.ad, semt: adres.semt?.ad }
  const tur = yer && konumTuru(yer)
  const goster = !!yer && !!tur && !adresSor
  const src = goster ? haritaGom(yer, uydu) : ''
  return (
    <section className={`konum ${tutuyor ? 'tutuyor' : ''}`} aria-label="Adresin konumu" style={tam ? { inset: 8 } : { left: c.x, top: c.y, width: c.w, height: c.h }}>
      <header {...tut('tasi')} onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button, a')) setTam(!tam) }}>
        <b>📍 Konum</b>
        {goster && <span className={`etiket ${TUR[tur][1]}`}>{TUR[tur][0]}</span>}
        <span className="konum-bos" />
        {goster && <button onClick={() => { setUydu(!uydu); yaz('konumUydu', !uydu) }}>{uydu ? 'Harita' : 'Uydu'}</button>}
        {goster && <a href={haritaSayfasi(yer)} target="_blank" rel="noreferrer" title="Google Haritalar'da aç">Google'da Aç</a>}
        <button onClick={() => setTam(!tam)} title={tam ? 'Eski boyuna getir' : 'Ekranı kapla'} aria-label={tam ? 'Eski boyuna getir' : 'Ekranı kapla'}>{tam ? '❐' : '□'}</button>
        <button className="konum-kapat" onClick={kapat} title="Kapat" aria-label="Konum penceresini kapat">✕</button>
      </header>
      {adres && !adresSor && <div className="konum-adres" title={adres.metin ?? ''}>{adres.metin?.trim() || adres.semt?.ad || 'Adres yazılmamış'}</div>}
      <div className="konum-govde">
        {goster ? <iframe key={src} ref={cerceve} src={src} title="Harita" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
          : adresSor ? <p>Müşterinin birden çok adresi var.<button className="k-btn turuncu" onClick={sec}>Adres Seçin</button></p>
            : <p>{musteriVar ? 'Bu müşterinin adresi yazılmamış.' : 'Müşteri açılınca adresi burada görünür.'}</p>}
      </div>
      {!tam && KENARLAR.map((k) => <i key={k} className={`konum-kenar ${k}`} {...tut(k)} />)}
    </section>
  )
}
