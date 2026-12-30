import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { buyuk, hataMetni, saat } from '../lib/format'
import { useGonderilenler } from '../lib/mesaj'

type Alici = { id: number; ad: string; telefon: boolean }

// Anasayfa: plasiyerin telefonuna bildirim olarak giden, cevap yazılamayan kısa mesaj
export default function PlasiyereMesaj() {
  const [alicilar, setAlicilar] = useState<Alici[]>([])
  const [kime, setKime] = useState('')
  const [metin, setMetin] = useState('')
  const [bekle, setBekle] = useState(false)
  const [sonuc, setSonuc] = useState<{ yazi: string; hata?: boolean } | null>(null)
  const { liste, yukle } = useGonderilenler()
  const alicilariAl = () => sb.rpc('mesaj_alicilar').then(({ data, error }) => { if (error) hataKaydet(error); else setAlicilar((data ?? []) as Alici[]) })
  useEffect(() => { void alicilariAl() }, [])
  const secilen = kime === 'hepsi' ? alicilar : alicilar.filter((a) => String(a.id) === kime)
  const telefonsuz = secilen.filter((a) => !a.telefon)
  const ad = (id: number) => buyuk(alicilar.find((a) => a.id === id)?.ad ?? '')
  const gonder = async () => {
    if (!secilen.length || !metin.trim() || bekle) return
    setBekle(true); setSonuc(null)
    const { error } = await sb.rpc('mesaj_gonder', { p_plasiyerler: secilen.map((a) => a.id), p_metin: metin })
    setBekle(false)
    if (error) { hataKaydet(error); setSonuc({ yazi: hataMetni(error), hata: true }); return }
    setMetin(''); setSonuc({ yazi: `Mesaj gönderildi: ${kime === 'hepsi' ? `${secilen.length} plasiyer` : buyuk(secilen[0].ad)}` })
    void yukle(); void alicilariAl()
  }
  return (
    <section className="mo pm" aria-label="Plasiyere mesaj">
      <form onSubmit={(e) => { e.preventDefault(); void gonder() }}>
        <b>Plasiyere Mesaj</b>
        <select value={kime} onChange={(e) => { setKime(e.target.value); setSonuc(null) }} aria-label="Kime">
          <option value="">Kime?</option>
          <option value="hepsi">TÜM PLASİYERLER</option>
          {alicilar.map((a) => <option key={a.id} value={a.id}>{buyuk(a.ad)}</option>)}
        </select>
        <input value={metin} maxLength={300} onChange={(e) => { setMetin(e.target.value); setSonuc(null) }} placeholder="Mesajı yazın, telefonuna bildirim gider" aria-label="Mesaj" />
        <button className="dugme" disabled={bekle || !secilen.length || !metin.trim()}>{bekle ? 'Gönderiliyor' : 'Gönder'}</button>
      </form>
      {telefonsuz.length > 0 && <small className="pm-uyari">Yeni uygulamada kayıtlı telefonu yok, bildirim gitmez; mesajı uygulamaya girince görür: {telefonsuz.map((a) => buyuk(a.ad)).join(', ')}</small>}
      {sonuc && <div className={`uyari ${sonuc.hata ? 'kirmizi' : 'yesil'}`} role="status">{sonuc.yazi}</div>}
      {liste.length > 0 && <details><summary>Bugün gönderilenler ({liste.length})</summary>
        {liste.map((m) => <div key={m.id} className="mo-satir kucuk"><div className="mo-kim"><small>{saat(m.zaman)}</small><b>{ad(m.plasiyer_id)}</b><span>{m.metin}</span></div>
          <span className={`mo-durum ${m.goruldu ? 'onaylandi' : ''}`}>{m.goruldu ? `Gördü · ${saat(m.goruldu)}` : 'Henüz görmedi'}</span></div>)}
      </details>}
    </section>
  )
}
