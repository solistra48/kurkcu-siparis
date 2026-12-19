import { telefonGoster } from '../lib/format'
import { cepAdresi, ceptenAra } from '../lib/cep'
import { hatArar, hattanAra } from '../lib/cepHat'

// Numara ve yanında ara işareti; yalnız işarete basınca aranır. Telefonda numara çevirme ekranı açılır.
// Bilgisayarda: bağlı telefon varsa (Kürkçü Ticaret uygulaması) komut internetten gider. Yoksa eski yol: cepteki "Arayan Numara" uygulamasına aynı Wi-Fi üzerinden gönderilir (http://adres:8780/ara?no=…).
// Arayan Numara eklentisinin 1.5 sürümü kuruluysa tıklamayı bu koddan önce o alır.
const telefonda = () => /Android|iPhone|iPad/i.test(navigator.userAgent)
let sonArama = 0

function kutu(...ic: (Node | string)[]) {
  document.querySelector('.tel-bilgi')?.remove()
  const k = document.createElement('div')
  k.className = 'tel-bilgi'; k.setAttribute('role', 'status'); k.append(...ic); document.body.append(k)
  return k
}
const dugme = (yazi: string, bas: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = yazi; b.onclick = bas; return b }

const ayaraGit = () => { document.querySelector('.tel-bilgi')?.remove(); dispatchEvent(new CustomEvent('sayfaya-git', { detail: ['tanim', 'cep'] })) }
const satir = (...d: Node[]) => { const k = document.createElement('div'); k.append(...d); return k }

function ara(no: string, adres: string) {
  sonArama = Date.now()
  const k = ceptenAra(adres, no, 4000) ? kutu(`📞 Cep telefonu arıyor: ${telefonGoster(no)}`, satir(dugme('Aramadı, ayarı aç', ayaraGit)))
    : kutu('Tarayıcı küçük pencereyi engelledi. Adres çubuğunun altındaki uyarıdan bu siteye izin verip yeniden basın.')
  setTimeout(() => k.remove(), 9000)
}

async function hatla(no: string) {
  sonArama = Date.now()
  kutu(`📞 ${telefonGoster(no)} · telefona gönderiliyor…`)
  const r = await hattanAra(no)
  const k = r.oldu ? kutu(`📞 ${r.mesaj}: ${telefonGoster(no)}`) : kutu(`⚠ ${r.mesaj}.`, satir(dugme('Ayarı aç', ayaraGit), dugme('Kapat', () => document.querySelector('.tel-bilgi')?.remove())))
  setTimeout(() => k.remove(), r.oldu ? 4000 : 12000)
}

export default function Tel({ no, bitisik }: { no: string | null | undefined; bitisik?: boolean }) {
  if (!no) return null
  return (
    <span className="tel-no">{bitisik ? no.replace(/\D/g, '') : telefonGoster(no)}<a className="tel" href={`tel:${no}`} title="Cep telefonundan ara" aria-label={`${telefonGoster(no)} ara`} onClick={(e) => {
      e.stopPropagation()
      if (telefonda()) return
      e.preventDefault()
      if (Date.now() - sonArama < 3000) return // çift tıklamada iki kez aramasın
      const a = cepAdresi()
      if (hatArar()) void hatla(no.replace(/\D/g, ''))
      else if (a) ara(no.replace(/\D/g, ''), a)
      else kutu('Arama yapacak telefon bağlı değil.', satir(dugme('Ayarı aç', ayaraGit), dugme('Kapat', () => document.querySelector('.tel-bilgi')?.remove())))
    }}><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg></a></span>
  )
}
