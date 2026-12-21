import { useEffect, useRef } from 'react'
import Musteriler from '../pages/Musteriler'

// Sipariş Al'dan ayrılmadan Müşteri Yönetimi; sepet olduğu gibi durur
export default function MusteriPencere({ ilk, yonetici, kapat }: { ilk?: number; yonetici: boolean; kapat: () => void }) {
  const ic = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const t = (e: KeyboardEvent) => { // içinde açılan pencere (ekstre, adres) varken Esc yalnız onu kapatır
      if (e.key === 'Escape' && !ic.current?.querySelector('.pencere-arka, [role=dialog], .ekstre')) { e.stopPropagation(); kapat() }
    }
    addEventListener('keydown', t, true); return () => removeEventListener('keydown', t, true)
  }, [kapat])
  return (
    <div className="pencere-arka">
      <div ref={ic} className="mp-ic" role="dialog" aria-label="Müşteri Yönetimi">
        <button className="dugme koyu" onClick={kapat}>✕ Siparişe dön</button>
        <Musteriler yonetici={yonetici} ilk={ilk} />
      </div>
    </div>
  )
}
