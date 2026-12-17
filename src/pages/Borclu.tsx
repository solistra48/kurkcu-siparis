import { useEffect, useMemo, useState } from 'react'
import { borcluGetir, dosyaAdi, excelIndir, pdfIndir, type Borclu } from '../lib/borclu'
import { hataMetni, tarih, telefonGoster, tl } from '../lib/format'

export default function BorcluListesi() {
  const [liste, setListe] = useState<Borclu[] | null>(null)
  const [hata, setHata] = useState('')
  const [bolge, setBolge] = useState('')
  const [hazirlaniyor, setHazirlaniyor] = useState('')
  const yukle = () => { setListe(null); setHata(''); borcluGetir().then(setListe, (e) => setHata(hataMetni(e))) }
  useEffect(yukle, [])
  const bolgeler = useMemo(() => [...new Set((liste ?? []).map((x) => x.bolge ?? 'Bölgesiz'))].sort((a, b) => a.localeCompare(b, 'tr')), [liste])
  const gorunen = (liste ?? []).filter((x) => !bolge || (x.bolge ?? 'Bölgesiz') === bolge)
  const toplam = gorunen.reduce((t, x) => t + Number(x.bakiye), 0)
  const disa = async (tur: 'excel' | 'pdf') => {
    setHazirlaniyor(tur)
    try { await (tur === 'excel' ? excelIndir(gorunen) : pdfIndir(gorunen)) } catch (e) { setHata(hataMetni(e)) } finally { setHazirlaniyor('') }
  }
  return (
    <div className="sayfa">
      <div className="kart">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 20, margin: 0, flex: 1 }}>Borçlu Cari Listesi</h2>
          <select className="giris-kutu" style={{ width: 'auto' }} value={bolge} onChange={(e) => setBolge(e.target.value)} aria-label="Bölge">
            <option value="">Tüm bölgeler</option>{bolgeler.map((b) => <option key={b}>{b}</option>)}
          </select>
          <button className="dugme" onClick={yukle}>Yenile</button>
          <button className="dugme ana" disabled={!gorunen.length || !!hazirlaniyor} onClick={() => disa('excel')}>{hazirlaniyor === 'excel' ? 'Hazırlanıyor…' : `Excel (${dosyaAdi()})`}</button>
          <button className="dugme koyu" disabled={!gorunen.length || !!hazirlaniyor} onClick={() => disa('pdf')}>{hazirlaniyor === 'pdf' ? 'Hazırlanıyor…' : `PDF (${dosyaAdi()})`}</button>
        </div>
        <p style={{ margin: 0, color: '#5B6472', fontSize: 14 }}>Yeni sistemdeki siparişler ve tahsilatlara göre bakiyesi borç olan müşteriler, büyükten küçüğe. Dosya adı yarının tarihidir.</p>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {!liste ? !hata && <p>Yükleniyor…</p> : (
          <table className="tablo" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ textAlign: 'left' }}><th>Müşteri adı</th><th>GSM</th><th>Bölge</th><th>Son ödeme</th><th style={{ textAlign: 'right' }}>Bakiye</th></tr></thead>
            <tbody>
              <tr style={{ fontWeight: 700, background: '#EEF2F7' }}><td>TOPLAMLAR ({gorunen.length} müşteri)</td><td /><td /><td /><td style={{ textAlign: 'right' }}>{tl(toplam)}</td></tr>
              {gorunen.map((x) => (
                <tr key={x.musteri_id} style={{ borderBottom: '1px solid #EEF0F3' }}>
                  <td>{x.ad}</td><td>{telefonGoster(x.gsm)}</td><td>{x.bolge ?? ''}</td><td>{tarih(x.son_odeme)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{tl(x.bakiye)}</td>
                </tr>
              ))}
              {gorunen.length === 0 && <tr><td colSpan={5} style={{ padding: 20, textAlign: 'center', color: '#5B6472' }}>Borçlu müşteri yok.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
