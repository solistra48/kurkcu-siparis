import { useEffect } from 'react'
import { sb, hataKaydet } from './supabase'
import { bip, bildirimGoster } from './bildirim'
import { bugunIst } from './depoKuyruk'

const METIN = 'Kazasız güzel bir gün olsun. İyi ki varsın.'

// Plasiyer uygulamayı o gün ilk açtığında (arkada açık kalıp öne gelince de) saat yazılır ve günaydın bildirimi çıkar.
// İlk giriş mi, sunucu karar verir; telefon yalnız aynı gün tekrar sormamak için tarihi tutar.
export function useGunaydin(plasiyer: number | null) {
  useEffect(() => {
    if (!plasiyer) return
    const ad = `ilk_giris:${plasiyer}`
    let soruyor = false
    const bak = async () => {
      const gun = bugunIst()
      if (soruyor || document.visibilityState !== 'visible' || new Date(Date.now() + 3 * 3600e3).getUTCHours() < 5 || localStorage.getItem(ad) === gun) return
      soruyor = true
      try {
        const { data, error } = await sb.rpc('ilk_giris_yaz')
        if (error) { hataKaydet(error); return } // bağlantı yoksa sonraki açılışta ya da internet gelince yeniden denenir
        localStorage.setItem(ad, gun)
        if (data) { bip(); void bildirimGoster('Günaydın ☀', METIN, 'gunaydin') }
      } finally { soruyor = false }
    }
    const f = () => void bak()
    f(); document.addEventListener('visibilitychange', f); addEventListener('online', f)
    return () => { document.removeEventListener('visibilitychange', f); removeEventListener('online', f) }
  }, [plasiyer])
}
