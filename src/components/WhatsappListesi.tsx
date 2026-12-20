import { useEffect, useRef, useState } from 'react'
import { saat, tarih, telefonGoster } from '../lib/format'
import { bekler, type Whatsapp, type Yazan } from '../lib/whatsapp'

// Sipariş Al'daki WhatsApp düğmesi: yazanlar burada birikir, yalnız seçilen müşterinin kutusu açılır
export default function WhatsappListesi({ wp, ac }: { wp: Whatsapp; ac: (y: Yazan) => void }) {
  const [yer, setYer] = useState<{ top: number; left: number } | null>(null)
  const [gizliler, setGizliler] = useState(false)
  const dugme = useRef<HTMLButtonElement>(null), pencere = useRef<HTMLDivElement>(null)
  const gizli = wp.liste.filter((y) => y.gizli)
  const gorunen = gizliler ? gizli : wp.liste.filter((y) => !y.gizli)
  const sayi = wp.liste.filter((y) => !y.gizli && bekler(y)).length
  const kapat = () => { setYer(null); setGizliler(false) }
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
    setYer({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, innerWidth - 388)) })
  }
  const zaman = (z: string) => (tarih(z) === tarih(new Date().toISOString()) ? saat(z) : `${tarih(z).slice(0, 5)} ${saat(z)}`)
  return <>
    <button ref={dugme} className={`wp-dugme ${sayi ? 'var' : ''}`} onClick={tikla} aria-expanded={!!yer} title="WhatsApp'tan yazanlar">WhatsApp{sayi > 0 && <b>{sayi}</b>}</button>
    {yer && <div ref={pencere} className="wp-liste" style={{ ...yer, maxHeight: `calc(100vh - ${yer.top + 12}px)` }} role="dialog" aria-label="WhatsApp'tan yazanlar">
      <div className="wp-baslik">{gizliler ? 'Gizlenenler' : "WhatsApp'tan yazanlar"}</div>
      <div className="wp-satirlar">
        {gorunen.map((y) => {
          const no = telefonGoster(y.numara)
          const ust = y.musteri ?? (y.numara && y.ad.replace(/\D/g, '').length >= 7 ? no : y.ad)
          const alt = [ust !== no && no, y.musteri && y.ad.replace(/\D/g, '').length < 7 && y.ad !== y.musteri && y.ad, !y.numara && 'numarası bulunamadı, adıyla aranır', y.numara && !y.musteri && 'kayıtsız'].filter(Boolean).join(' · ')
          return <div key={y.id} className={`wp-satir ${gizliler || !bekler(y) ? 'bakildi' : ''}`}>
            <button className="wp-ac" disabled={gizliler} onClick={() => { kapat(); ac(y) }}><span><b>{ust}</b><small>{alt}</small></span><time>{zaman(y.zaman)}</time></button>
            <button className="wp-gizle" onClick={() => wp.degistir(y, { gizli: !y.gizli })}>{gizliler ? 'Geri al' : 'Gösterme'}</button>
          </div>
        })}
        {!gorunen.length && <p>{gizliler ? 'Gizlenen kimse yok.' : 'Son iki günde yazan yok.'}</p>}
      </div>
      {(gizliler || gizli.length > 0) && <button className="wp-alt" onClick={() => setGizliler(!gizliler)}>{gizliler ? '← Listeye dön' : `Gizlenenler (${gizli.length})`}</button>}
    </div>}
  </>
}
