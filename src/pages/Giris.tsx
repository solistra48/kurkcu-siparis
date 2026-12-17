import { useState } from 'react'
import { sb, kullaniciEposta } from '../lib/supabase'
import { hataMetni } from '../lib/format'

export default function Giris() {
  const [ad, setAd] = useState(() => localStorage.getItem('son_kullanici') ?? '')
  const [sifre, setSifre] = useState('')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)

  const gir = async (e: React.FormEvent) => {
    e.preventDefault()
    setBekle(true); setHata('')
    const { error } = await sb.auth.signInWithPassword({ email: kullaniciEposta(ad), password: sifre })
    setBekle(false)
    if (error) setHata(hataMetni(error))
    else localStorage.setItem('son_kullanici', ad)
  }

  return (
    <div className="giris-sayfa">
      <form className="kart" onSubmit={gir}>
        <div className="logo" style={{ justifyContent: 'center', fontSize: 20, color: 'var(--yazi)' }}>
          <b style={{ color: '#fff' }}>KT</b>Kürkçü Ticaret
        </div>
        <label className="alan">Kullanıcı adı
          <input className="giris-kutu" autoComplete="username" value={ad} onChange={(e) => setAd(e.target.value)} required />
        </label>
        <label className="alan">Şifre
          <input className="giris-kutu" type="password" autoComplete="current-password" value={sifre} onChange={(e) => setSifre(e.target.value)} required />
        </label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <button className="dugme ana buyuk" disabled={bekle}>{bekle ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
      </form>
    </div>
  )
}
