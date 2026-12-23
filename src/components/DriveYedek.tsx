import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { driveKodu } from '../lib/driveKodu'

// Yedeğin Google Drive'a son ne zaman kopyalandığı ve ilk kurulum
export default function DriveYedek() {
  const [d, setD] = useState<{ son: string; adet: number } | null | undefined>(undefined)
  const [kurulum, setKurulum] = useState(false)
  const [mesaj, setMesaj] = useState('')
  const [kod, setKod] = useState('')
  useEffect(() => { void sb.from('yedek_drive').select('son, adet').maybeSingle().then(({ data, error }) => { if (error) hataKaydet(error); else setD(data) }) }, [])
  const kopyala = async () => {
    setMesaj('')
    const { data, error } = await sb.rpc('drive_anahtari')
    if (error || !data) { if (error) hataKaydet(error); setMesaj(error ? hataMetni(error) : 'Kod hazırlanamadı.'); return }
    const k = driveKodu(data as string)
    try { await navigator.clipboard.writeText(k); setMesaj('✓ Kod kopyalandı') } catch { setKod(k); setMesaj('Aşağıdaki kodun tamamını kopyalayın') }
  }
  if (d === undefined) return null
  const eski = !!d && Date.now() - new Date(d.son).getTime() > 6 * 3600e3
  return (
    <>
      <div className={`uyari ${!d || eski ? 'turuncu' : 'yesil'}`}>
        <b>{!d ? 'Google Drive kopyası kurulu değil' : eski ? 'Google Drive kopyası durmuş' : '✓ Yedekler Google Drive\'a gidiyor'}</b>
        {d && <small> (son: {tarih(d.son)} {saat(d.son)} · {d.adet} dosya)</small>}
        {!kurulum && <div><button className="dugme" style={{ marginTop: 6 }} onClick={() => setKurulum(true)}>{d ? 'Yeniden Kur' : 'Kur'}</button></div>}
      </div>
      {kurulum && <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li><button className="dugme ana" onClick={() => void kopyala()}>Kodu Kopyala</button> {mesaj && <b role="status">{mesaj}</b>}
          {kod && <textarea className="giris-kutu" readOnly rows={4} value={kod} onFocus={(e) => e.target.select()} aria-label="Drive kodu" />}</li>
        <li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">Google sayfasını açın</a>, içindeki yazıyı silip kodu yapıştırın.</li>
        <li>Üstteki disket simgesine, sonra <b>Çalıştır</b>'a basın.</li>
        <li>Google izin isteyince hesabınızı seçip izin verin. "Doğrulanmadı" uyarısı çıkarsa <b>Gelişmiş</b> → <b>git</b> deyin; kod size ait olduğu için çıkar.</li>
        <li>Altta "TAMAM" yazınca bitti. Kodu kimseyle paylaşmayın.</li>
      </ol>}
    </>
  )
}
