import { useEffect, useState } from 'react'

// Karanlık / aydınlık seçimi bu bilgisayarda durur. Yalnız bilgisayar görünümünde geçer; telefon ekranları hep aydınlık.
const AD = 'tema'
const karanlikMi = () => { try { return localStorage.getItem(AD) === 'karanlik' } catch { return false } }
const uygula = (k: boolean) => { if (k) document.documentElement.dataset.tema = 'karanlik'; else delete document.documentElement.dataset.tema }

export function useTema(masaustu: boolean): [boolean, () => void] {
  const [karanlik, setKaranlik] = useState(karanlikMi)
  useEffect(() => { uygula(karanlik && masaustu) }, [karanlik, masaustu])
  useEffect(() => { // başka sekmede değişince burada da değişsin
    const f = (e: StorageEvent) => { if (e.key === AD) setKaranlik(karanlikMi()) }
    addEventListener('storage', f); return () => removeEventListener('storage', f)
  }, [])
  return [karanlik, () => { const y = !karanlik; try { localStorage.setItem(AD, y ? 'karanlik' : 'aydinlik') } catch { /* seçim yalnız bu açılışta geçer */ } setKaranlik(y) }]
}
