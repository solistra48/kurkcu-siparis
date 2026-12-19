import { useEffect, useState } from 'react'
import { isleriGonder, redSil, useIsler } from '../lib/gonder'

// İnternet gelmeyi bekleyen kayıtlar: tek satır, dokununca içindekiler görünür
export default function Bekleyenler() {
  const { isler, redler } = useIsler()
  const [acik, setAcik] = useState(false)
  const [bekle, setBekle] = useState(false)
  useEffect(() => {
    const f = () => void isleriGonder()
    f(); const t = setInterval(f, 20_000); addEventListener('online', f); document.addEventListener('visibilitychange', f)
    return () => { clearInterval(t); removeEventListener('online', f); document.removeEventListener('visibilitychange', f) }
  }, [])
  if (!isler.length && !redler.length) return null
  return (
    <div className="m-bekleyenler">
      {isler.length > 0 && <button className="m-bekleyen" aria-expanded={acik} onClick={() => setAcik(!acik)}><b>⏳ {isler.length} kayıt gönderilmeyi bekliyor</b><small>İnternet gelince kendiliğinden gidecek. Yeniden girmeyin.</small></button>}
      {acik && isler.length > 0 && <div className="m-bekleyen-liste">{isler.map((x) => <div key={x.no}>{x.ozet}</div>)}
        <button disabled={bekle} onClick={async () => { setBekle(true); await isleriGonder(); setBekle(false) }}>{bekle ? 'Deneniyor…' : 'Şimdi gönder'}</button></div>}
      {redler.map((x) => <div key={x.no} className="m-uyari kirmizi" onClick={() => redSil(x.no)}><b>{x.ozet}</b> kaydedilemedi: {x.hata} Merkeze bildirildi. <u>Tamam</u></div>)}
    </div>
  )
}
