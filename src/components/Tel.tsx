import { telefonGoster } from '../lib/format'

// Numara ve yanında ara işareti; yalnız işarete basınca aranır. Bilgisayarda Firefox'taki "Arayan Numara" eklentisi tıklamayı alır ve cep telefonuna aratır;
// eklenti tek tıkı bilmiyorsa sağ tık › "Telefondan ara" aynı işi yapar. Telefonda numara çevirme ekranı açılır.
const telefonda = () => /Android|iPhone|iPad/i.test(navigator.userAgent)
export default function Tel({ no, bitisik }: { no: string | null | undefined; bitisik?: boolean }) {
  if (!no) return null
  return (
    <span className="tel-no">{bitisik ? no.replace(/\D/g, '') : telefonGoster(no)}<a className="tel" href={`tel:${no}`} title="Cep telefonundan ara" aria-label={`${telefonGoster(no)} ara`} onClick={(e) => {
      e.stopPropagation()
      if (telefonda()) return
      e.preventDefault()
      const k = document.createElement('div')
      k.className = 'tel-bilgi'; k.textContent = 'Cepten aramak için telefon işaretine sağ tıklayıp "Telefondan ara"ya basın.'
      document.querySelector('.tel-bilgi')?.remove(); document.body.append(k); setTimeout(() => k.remove(), 5000)
    }}><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg></a></span>
  )
}
