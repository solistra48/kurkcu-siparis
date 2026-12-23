import { useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih, tl } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { kalan, type Soz } from '../lib/soz'

const sayiOku = (s: string) => { const n = Number(s.replace(/\s|₺/g, '').replace(/\./g, '').replace(',', '.')); return s.trim() === '' ? null : n }
const yaz = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
// Hızlı seçim: bugün, yarın, en yakın cuma, bir hafta sonra, ay başı
const gunler = () => {
  const b = bugunIst(), g = new Date(b).getUTCDay(), ay = new Date(b); ay.setUTCMonth(ay.getUTCMonth() + 1, 1)
  return [['Bugün', b], ['Yarın', bugunIst(-1)], ['Cuma', bugunIst(-(((5 - g + 7) % 7) || 7))], ['1 hafta sonra', bugunIst(-7)], ['Ay başı', ay.toISOString().slice(0, 10)]] as const
}

// Borçlunun ne zaman, ne kadar ödeyeceği
export default function SozPencere({ musteri, soz, kapat, bitti }: { musteri: { id: number; ad: string; bakiye: number }; soz?: Soz; kapat: () => void; bitti: () => void }) {
  const gecmis = soz && soz.tarih < bugunIst()
  const [gun, setGun] = useState(soz && !gecmis ? soz.tarih : '')
  const [tutar, setTutar] = useState(yaz(soz ? kalan(soz) || Number(musteri.bakiye) : Number(musteri.bakiye)))
  const [notu, setNotu] = useState(soz?.notu ?? '')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const gonder = async (t: string | null) => {
    const n = sayiOku(tutar)
    if (t !== null && !t) return setHata('Hangi gün ödeyeceğini seçin.')
    if (t !== null && !(n && n > 0)) return setHata('Tutarı kontrol edin.')
    setBekle(true)
    const { error } = await sb.rpc('odeme_sozu_yaz', { p_musteri: musteri.id, p_tarih: t, p_tutar: t ? n : null, p_not: notu })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <form className="pencere" style={{ maxWidth: 460 }} role="dialog" aria-label="Ödeme sözü" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void gonder(gun) }}>
        <div><h2 style={{ fontSize: 18 }}>{musteri.ad}</h2><span className="soluk">Borcu {tl(musteri.bakiye)}</span></div>
        {soz && <div className={`uyari ${gecmis ? 'kirmizi' : 'turuncu'}`}>{tarih(soz.tarih)} günü {tl(soz.tutar)} ödeyecekti{Number(soz.odenen) > 0 ? `, ${tl(soz.odenen)} ödedi` : gecmis ? ', ödemedi' : ''}.{soz.kacinci > 1 ? ` Bu ${soz.kacinci}. sözü.` : ''}</div>}
        <div className="alan" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>Ne zaman ödeyecek?
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{gunler().map(([a, g]) => <button key={a} type="button" className={`dugme ${gun === g ? 'koyu' : ''}`} style={{ padding: '6px 10px' }} onClick={() => { setGun(g); setHata('') }}>{a}</button>)}</div>
          <input type="date" className="giris-kutu" value={gun} min={bugunIst()} onChange={(e) => { setGun(e.target.value); setHata('') }} aria-label="Söz tarihi" /></div>
        <label className="alan">TUTAR<input className="giris-kutu" inputMode="decimal" value={tutar} onFocus={(e) => e.target.select()} onChange={(e) => setTutar(e.target.value)} aria-label="Söz tutarı" /></label>
        <label className="alan">NOT<input className="giris-kutu" value={notu} onChange={(e) => setNotu(e.target.value)} placeholder="Örn. maaş günü, öğleden sonra arayın" /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', gap: 8 }}>
          {soz && <button type="button" className="dugme" style={{ color: 'var(--kirmizi)', marginRight: 'auto' }} disabled={bekle} onClick={() => confirm('Ödeme sözü kaldırılsın mı?') && void gonder(null)}>Sözü Kaldır</button>}
          <button type="button" className="dugme" style={{ marginLeft: soz ? undefined : 'auto' }} onClick={kapat}>Vazgeç</button><button className="dugme ana" disabled={bekle}>Kaydet</button>
        </div>
      </form>
    </div>
  )
}
