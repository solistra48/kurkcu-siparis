import { useEffect, useState } from 'react'
import { useMilangaz, type MilangazDurum } from '../lib/milangaz'
import { telefonGoster } from '../lib/format'
import './milangazBilgi.css'

// Milangaz şifresi ve DNA onayının sonucu: hangi sayfada olunursa olsun sağ altta çıkar.
// Başarılı sonuç 20 saniyede kalkar, alınamayan kapatılana kadar durur. Kapatmak yalnız kutuyu gizler, "Onaylandı" bilgisi siparişte kalır.
export default function MilangazBilgi() {
  const d = useMilangaz()
  const [gizli, setGizli] = useState<MilangazDurum | null>(null)
  useEffect(() => {
    if (!d?.bitti || d.hata) return
    const t = setTimeout(() => setGizli(d), 20000)
    return () => clearTimeout(t)
  }, [d])
  if (!d || d === gizli) return null
  const sifre = d.is === 'sifre'
  const baslik = !d.bitti ? (sifre ? 'Şifre isteniyor…' : 'Şifre onaylanıyor…') : d.hata ? (sifre ? '✕ Şifre alınamadı' : '✕ Şifre onaylanmadı') : sifre ? '✓ Şifre müşteriye gönderildi' : '✓ Şifre onaylandı'
  return (
    <div className={`mg-bilgi ${!d.bitti ? 'surer' : d.hata ? 'hata' : 'tamam'}`} role={d.hata ? 'alert' : 'status'}>
      <div className="mg-bas"><b>{baslik}</b><button type="button" aria-label="Bilgiyi kapat" onClick={() => setGizli(d)}>✕</button></div>
      <div className="mg-kim">{d.ad && <b>{d.ad}</b>}{d.ad && ' · '}{telefonGoster('0' + d.telefon)}</div>
      <div>{d.metin}</div>
    </div>
  )
}
