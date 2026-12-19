import { telefonGoster } from '../lib/format'

// Numara ve yanında ara işareti; yalnız işarete basınca aranır. Telefonda numara çevirme ekranı açılır.
// Bilgisayarda arama komutu, cepteki "Arayan Numara" uygulamasına aynı Wi-Fi üzerinden gönderilir (http://adres:8780/ara?no=…).
// Güvenli (https) sayfa yerel adrese arka planda istek atamadığı için komut bir an açılıp kapanan küçük bir pencereyle gider.
// Arayan Numara eklentisinin 1.5 sürümü kuruluysa tıklamayı bu koddan önce o alır.
const telefonda = () => /Android|iPhone|iPad/i.test(navigator.userAgent)
const ANAHTAR = 'cepAdresi'
const YEREL = /^(192\.168\.\d{1,3}|10\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3})\.\d{1,3}(:\d{2,5})?$/
const oku = () => { try { const a = localStorage.getItem(ANAHTAR) ?? ''; return YEREL.test(a) ? a : '' } catch { return '' } }
let sonArama = 0

function kutu(...ic: (Node | string)[]) {
  document.querySelector('.tel-bilgi')?.remove()
  const k = document.createElement('div')
  k.className = 'tel-bilgi'; k.setAttribute('role', 'status'); k.append(...ic); document.body.append(k)
  return k
}
const dugme = (yazi: string, bas: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = yazi; b.onclick = bas; return b }

function adresSor(no: string) {
  const g = document.createElement('input')
  g.value = oku(); g.placeholder = '192.168.1.50'; g.setAttribute('aria-label', 'Telefonun adresi')
  const hata = document.createElement('small')
  const kaydet = () => {
    const a = g.value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    if (!YEREL.test(a)) { hata.textContent = 'Adres 192.168.1.50 gibi olmalı.'; return }
    try { localStorage.setItem(ANAHTAR, a) } catch { /* saklanamazsa yalnız bu arama yapılır */ }
    ara(no, a)
  }
  g.onkeydown = (e) => { if (e.key === 'Enter') kaydet(); if (e.key === 'Escape') k.remove() }
  const alt = document.createElement('div'); alt.append(dugme('Kaydet ve ara', kaydet), dugme('Vazgeç', () => k.remove()))
  const k = kutu('Cep telefonunun adresini yazın. Telefonda "Arayan Numara" uygulamasını açınca ekranında yazar.', g, hata, alt)
  g.focus()
}

function ara(no: string, adres: string) {
  sonArama = Date.now()
  const w = window.open(`http://${adres.includes(':') ? adres : `${adres}:8780`}/ara?no=${encodeURIComponent(no)}`, 'cepten-ara', `popup,width=260,height=120,left=${screen.availWidth - 280},top=${screen.availHeight - 180}`)
  if (!w) { const k = kutu('Firefox küçük pencereyi engelledi. Adres çubuğunun altındaki uyarıdan bu siteye izin verip yeniden basın.'); setTimeout(() => k.remove(), 9000); return }
  setTimeout(() => { try { w.close() } catch { /* kullanıcı kapatmış */ } }, 4000)
  const alt = document.createElement('div'); alt.append(dugme('Aramadı, adresi değiştir', () => adresSor(no)))
  const k = kutu(`📞 Cep telefonu arıyor: ${telefonGoster(no)}`, alt)
  setTimeout(() => k.remove(), 9000)
}

export default function Tel({ no, bitisik }: { no: string | null | undefined; bitisik?: boolean }) {
  if (!no) return null
  return (
    <span className="tel-no">{bitisik ? no.replace(/\D/g, '') : telefonGoster(no)}<a className="tel" href={`tel:${no}`} title="Cep telefonundan ara" aria-label={`${telefonGoster(no)} ara`} onClick={(e) => {
      e.stopPropagation()
      if (telefonda()) return
      e.preventDefault()
      if (Date.now() - sonArama < 3000) return // çift tıklamada iki kez aramasın
      const a = oku(), n = no.replace(/\D/g, '')
      if (a) ara(n, a); else adresSor(n)
    }}><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg></a></span>
  )
}
