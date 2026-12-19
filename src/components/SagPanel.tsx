import { useState, type ReactNode } from 'react'

// Ana sayfanın sağ sütunundaki kutu: başlığına basınca yerinde açılıp kapanır, nasıl bırakıldıysa öyle açılır
export default function SagPanel({ ad, ozet, renk, anahtar, children }: { ad: string; ozet: string; renk?: 'kirmizi' | 'yesil'; anahtar: string; children: ReactNode }) {
  const [acik, setAcik] = useState(() => { try { return localStorage.getItem(anahtar) !== '0' } catch { return true } })
  const degis = () => setAcik((a) => { try { localStorage.setItem(anahtar, a ? '0' : '1') } catch { /* hatırlanmazsa açık gelir */ } return !a })
  return (
    <section className={`sp ${renk ?? ''}`} aria-label={ad}>
      <button className="sp-bas" aria-expanded={acik} onClick={degis}><span><b>{ad}</b><small>{ozet}</small></span><i>{acik ? '▲' : '▼'}</i></button>
      {acik && <div className="sp-ic">{children}</div>}
    </section>
  )
}
