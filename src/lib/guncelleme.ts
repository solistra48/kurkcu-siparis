// Yeni sürüm yayınlandıysa sayfayı yeniler. Telefonda uygulama arka planda kalıp
// tekrar açıldığında da (görünür olunca) kontrol eder.
declare const __SURUM__: string

let kontrolEdiliyor = false
async function kontrol() {
  if (kontrolEdiliyor || document.visibilityState !== 'visible') return
  kontrolEdiliyor = true
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}surum.json?t=${Date.now()}`, { cache: 'no-store' })
    if (r.ok) {
      const { surum } = (await r.json()) as { surum: string }
      // Yazılmakta olan bir form varsa kullanıcıyı bölmemek için yalnızca boştayken yenile
      const yaziliyor = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement
      if (surum && surum !== __SURUM__ && !yaziliyor) location.reload()
    }
  } catch { /* çevrimdışı: sonra tekrar denenir */ } finally { kontrolEdiliyor = false }
}

export function guncellemeyiIzle() {
  if (import.meta.env.DEV) return
  document.addEventListener('visibilitychange', kontrol)
  addEventListener('focus', kontrol)
  setInterval(kontrol, 5 * 60 * 1000)
}
