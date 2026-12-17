import { useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni } from '../lib/format'

// Bekleyen siparişi olan müşteri tekrar aradığında plasiyerin ekranına uyarı düşürür
export function TekrarAradiDugme({ siparisId, klasik }: { siparisId: number; klasik?: boolean }) {
  const [durum, setDurum] = useState<'' | 'bekle' | 'tamam' | string>('')
  const gonder = async () => {
    setDurum('bekle')
    const { error } = await sb.rpc('siparis_tekrar_aradi', { p_siparis: siparisId })
    if (error) { hataKaydet(error); setDurum(hataMetni(error)) } else setDurum('tamam')
  }
  if (durum === 'tamam') return <b style={{ marginLeft: 8 }}>Plasiyere bildirildi ✓</b>
  return (
    <>
      <button className={klasik ? 'k-btn kirmizi' : 'dugme'} style={{ marginLeft: 8, padding: klasik ? '2px 10px' : '4px 10px', fontSize: 12 }} disabled={durum === 'bekle'} onClick={gonder}>Tekrar aradı, plasiyere bildir</button>
      {durum && durum !== 'bekle' && <span style={{ marginLeft: 6, color: '#991B1B' }}>{durum}</span>}
    </>
  )
}
