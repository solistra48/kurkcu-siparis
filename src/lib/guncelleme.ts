// Yeni sürüm yayınlandıysa sayfayı yeniler. Telefonda uygulama arka planda kalıp
// tekrar açıldığında da (görünür olunca) kontrol eder.
// Telefon uygulaması kullanılırken yenilenmez (istenen bu): yeni sürüm yalnız uygulama açılırken
// ya da en az bir saat arka planda kaldıktan sonra öne gelince alınır.
import { Capacitor } from '@capacitor/core'
const UYGULAMA = Capacitor.isNativePlatform()

declare const __SURUM__: string

let kontrolEdiliyor = false
// Açık sipariş kutuları varken yenileme bekler, yoksa yarım siparişler silinir
let durduruldu = false
export const yenilemeyiDurdur = (v: boolean) => { durduruldu = v }
async function kontrol() {
  if (kontrolEdiliyor || document.visibilityState !== 'visible') return
  kontrolEdiliyor = true
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}surum.json?t=${Date.now()}`, { cache: 'no-store' })
    if (r.ok) {
      const { surum } = (await r.json()) as { surum: string }
      // Yazılmakta olan bir form varsa kullanıcıyı bölmemek için yalnızca boştayken yenile
      const yaziliyor = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement
      if (surum && surum !== __SURUM__ && !yaziliyor && !durduruldu) {
        // Önbellekteki eski sayfa yerine yenisini zorla: adrese sürüm eklenir (aynı sürüme ikinci kez gitme)
        const u = new URL(location.href)
        if (u.searchParams.get('v') === surum) return
        u.searchParams.set('v', surum)
        location.replace(u.toString())
      }
    }
  } catch { /* çevrimdışı: sonra tekrar denenir */ } finally { kontrolEdiliyor = false }
}

const UZUN_ARA = 60 * 60 * 1000
function uygulamadaIzle() {
  let gizlendi = 0
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { gizlendi = Date.now(); return }
    const ara = gizlendi ? Date.now() - gizlendi : 0
    gizlendi = 0
    // Yarım kalmış ödeme ya da açık pencere varsa dokunma
    if (ara >= UZUN_ARA && !document.querySelector('.m-perde, .m-odeme, .m-odeme-form, dialog[open]')) void kontrol()
  })
}

export function guncellemeyiIzle() {
  if (import.meta.env.DEV) return
  if (UYGULAMA) { uygulamadaIzle(); return } // açılışta sayfa zaten sunucudan taze gelir (index.html no-cache)
  void kontrol()
  document.addEventListener('visibilitychange', kontrol)
  addEventListener('focus', kontrol)
  setInterval(kontrol, 2 * 60 * 1000)
}
