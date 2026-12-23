import { useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, buyuk } from '../lib/format'
import { molada, useMolalar } from '../lib/mola'

// Arıza kaydı: sipariş gibi plasiyere düşer, telefonda farklı renkte görünür
const HAZIR = ['Gaz kaçırıyor', 'Dedantör arızalı', 'Hortum değişecek', 'Vana açılmıyor / sıkışmış', 'Tüp boş ya da eksik geldi', 'Ocak yanmıyor']
export const ARIZA_RENK = 'var(--ariza)'

export function ArizaPencere({ musteriId, musteriAd, adresId, plasiyerId, plasiyerler, semttekiler, kapat, bitti }: {
  musteriId: number; musteriAd: string; adresId: number | null; plasiyerId: number | null
  plasiyerler: { id: number; ad: string }[]; semttekiler: { id: number; ad: string }[]; kapat: () => void; bitti: (mesaj: string) => void
}) {
  const [konu, setKonu] = useState<string[]>([])
  const [aciklama, setAciklama] = useState('')
  const [plasiyer, setPlasiyer] = useState<number | ''>(plasiyerId ?? '')
  const [hepsi, setHepsi] = useState(false)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const { liste: molalar } = useMolalar()
  const mola = molalar?.find((m) => m.plasiyer_id === plasiyer && molada(m))
  const plAd = plasiyerler.find((p) => p.id === plasiyer)?.ad ?? ''
  const metin = [konu.join(', '), aciklama.trim()].filter(Boolean).join('. ')
  const gonder = async () => {
    setHata('')
    if (!plasiyer) { setHata('Plasiyer seçin.'); return }
    if (metin.length < 5) { setHata('Arızayı açıklayın.'); return }
    setBekle(true)
    const { data, error } = await sb.rpc('ariza_kaydet', { p: { musteri_id: musteriId, adres_id: adresId, plasiyer_id: plasiyer, aciklama: metin } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    const fis = (data as { fis_no: number }[])?.[0]?.fis_no
    bitti(mola ? `Arıza kaydedildi · ${musteriAd} · fiş ${fis} · ${plAd} yemekte, ${saat(mola.bitis)}'den sonra düşecek` : `Arıza kaydı gönderildi · ${musteriAd} · fiş ${fis} · ${plAd}`)
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={{ maxWidth: 560, borderTop: `6px solid ${ARIZA_RENK}` }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Arıza kaydı">
        <h2 style={{ fontSize: 18, color: ARIZA_RENK }}>Arıza Kaydı · {musteriAd}</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {HAZIR.map((h) => {
            const acik = konu.includes(h)
            return <button key={h} className="dugme" style={acik ? { background: ARIZA_RENK, color: '#fff', borderColor: ARIZA_RENK } : undefined}
              onClick={() => setKonu((k) => (acik ? k.filter((x) => x !== h) : [...k, h]))}>{h}</button>
          })}
        </div>
        <label className="alan">AYRINTILI AÇIKLAMA
          <textarea className="giris-kutu" rows={5} value={aciklama} onChange={(e) => setAciklama(e.target.value)} autoFocus
            placeholder="Örn. Dün aldığı 12 kg tüp dedantörü takınca kokuyor. Mutfakta, ocağın altında. Akşam 18:00'den sonra evde." />
        </label>
        <label className="alan">PLASİYER
          <select className="giris-kutu" value={plasiyer} onChange={(e) => (e.target.value === 'diger' ? setHepsi(true) : setPlasiyer(Number(e.target.value) || ''))}>
            <option value="">Seçin</option>{(hepsi ? plasiyerler : semttekiler).map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}{!hepsi && semttekiler.length < plasiyerler.length && <option value="diger">Diğer Plasiyerler…</option>}
          </select>
        </label>
        {mola && <div className="uyari kirmizi" style={{ fontWeight: 600 }}>🍽 {plAd} yemekte. Bu kayıt ona {saat(mola.bitis)}'den sonra düşer. Gaz kaçağıysa kendisini telefonla arayın ya da başka plasiyer seçin.</div>}
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme" style={{ background: ARIZA_RENK, color: '#fff', borderColor: ARIZA_RENK, fontWeight: 700 }} disabled={bekle} onClick={gonder}>{bekle ? 'Gönderiliyor…' : 'Arıza Kaydını Gönder'}</button>
        </div>
      </div>
    </div>
  )
}
