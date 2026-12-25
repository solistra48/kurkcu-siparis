import { useEffect, useRef, useState } from 'react'
import { saat, tarih, telefonGoster } from '../lib/format'
import { useAramalar, duzNo, type Gelen } from '../lib/aramalar'

const KAYNAK: Record<string, string> = { cep: 'cep', sabit: 'sabit hat' }

// Üst menüdeki Aramalar düğmesi: telefon çalınca gelen numaralar burada birikir, tıklayınca sipariş kutusu açılır
export default function AramaListesi({ ac }: { ac: (no: string, ad: string) => void }) {
  const ar = useAramalar()
  const [yer, setYer] = useState<{ top: number; left: number } | null>(null)
  const dugme = useRef<HTMLButtonElement>(null), pencere = useRef<HTMLDivElement>(null)
  const sayi = ar.liste.filter((y) => !ar.goruldu.has(y.id)).length
  const kapat = () => setYer(null)
  useEffect(() => {
    if (!yer) return
    const tik = (e: PointerEvent) => { if (!pencere.current?.contains(e.target as Node) && !dugme.current?.contains(e.target as Node)) kapat() }
    const tus = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); kapat(); dugme.current?.focus() } }
    addEventListener('pointerdown', tik); addEventListener('keydown', tus, true)
    return () => { removeEventListener('pointerdown', tik); removeEventListener('keydown', tus, true) }
  }, [yer])
  const tikla = () => {
    if (yer) return kapat()
    const r = dugme.current!.getBoundingClientRect()
    setYer({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, innerWidth - 448)) })
  }
  const zaman = (z: string) => (tarih(z) === tarih(new Date().toISOString()) ? saat(z) : `${tarih(z).slice(0, 5)} ${saat(z)}`)
  const sec = (y: Gelen) => { kapat(); ar.gor(y.id); ac(duzNo(y.numara), y.musteri ?? '') }
  return <>
    <button ref={dugme} className={`ar-dugme ${sayi ? 'var' : ''}`} onClick={tikla} aria-expanded={!!yer} title="Gelen aramalar">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg><span>Aramalar{sayi > 0 && <b>{sayi}</b>}</span></button>
    {yer && <div ref={pencere} className="ar-liste" style={{ ...yer, maxHeight: `calc(100vh - ${yer.top + 12}px)` }} role="dialog" aria-label="Gelen aramalar">
      <div className="ar-baslik">Gelen aramalar{sayi > 0 && <button className="ar-hepsi" onClick={ar.hepsiGor}>Hepsini gördüm</button>}</div>
      <div className="ar-satirlar">
        {ar.liste.map((y) => {
          const no = telefonGoster(duzNo(y.numara))
          const ust = y.musteri || no
          const alt = [y.musteri && no, !y.musteri && 'kayıtsız', KAYNAK[y.kaynak ?? '']].filter(Boolean).join(' · ')
          return <div key={y.id} className={`ar-satir ${ar.goruldu.has(y.id) ? 'bakildi' : ''}`}>
            <button className="ar-ac" onClick={() => sec(y)}><span><b>{ust}</b>{alt && <small>{alt}</small>}</span><time>{zaman(y.zaman)}</time></button>
          </div>
        })}
        {!ar.liste.length && <p>Son 24 saatte arayan yok.</p>}
      </div>
    </div>}
  </>
}
