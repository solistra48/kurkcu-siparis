import { useEffect, useMemo, useState } from 'react'
import { bakiyeGetir, dosyaAdi, excelIndir, pdfIndir, type Borclu, type BakiyeTuru } from '../lib/borclu'
import { sb } from '../lib/supabase'
import Tel from '../components/Tel'
import { hataMetni, tarih, tl } from '../lib/format'
import { sozleriGetir, type Soz } from '../lib/soz'
import SozPencere from '../components/SozPencere'
import './klasik.css'

// Sütun başlarındaki arama kutuları; hepsi birlikte süzer
const KOLON = [['ad', 'Müşteri adı'], ['gsm', 'GSM'], ['semt', 'Semt'], ['satis', 'Son satış'], ['odeme', 'Son ödeme'], ['bakiye', 'Bakiye']] as const
type Kolon = (typeof KOLON)[number][0]
const buyuk = (v: string) => v.trim().toLocaleUpperCase('tr-TR')
const rakam = (v: string) => v.replace(/\D/g, '')

export default function BorcluListesi() {
  const [liste, setListe] = useState<Borclu[] | null>(null)
  const [hata, setHata] = useState('')
  const [semt, setSemt] = useState('')
  const [plasiyer, setPlasiyer] = useState('')
  const [plasiyerler, setPlasiyerler] = useState<Record<number, string>>({})
  useEffect(() => { sb.from('plasiyer').select('id, ad').then(({ data }) => setPlasiyerler(Object.fromEntries((data ?? []).map((p) => [p.id, p.ad])))) }, [])
  const [sozler, setSozler] = useState<Record<number, Soz>>({})
  const [sozSuz, setSozSuz] = useState<'' | 'bugun' | 'gecikti' | 'soz'>('')
  const [sozAc, setSozAc] = useState<Borclu | null>(null)
  const sozYukle = () => { sozleriGetir().then((l) => setSozler(Object.fromEntries(l.map((x) => [x.musteri_id, x]))), (e) => setHata(hataMetni(e))) }
  const [hazirlaniyor, setHazirlaniyor] = useState('')
  const [tur, setTur] = useState<BakiyeTuru>('borclu')
  const yukle = () => { setListe(null); setHata(''); bakiyeGetir(tur).then(setListe, (e) => setHata(hataMetni(e))); sozYukle() }
  useEffect(yukle, [tur]) // eslint-disable-line react-hooks/exhaustive-deps
  const ek = tur === 'borclu' ? '' : tur === 'alacakli' ? '-alacakli' : '-tum'
  const pdfBaslik = tur === 'borclu' ? 'BORÇLU CARİ LİSTESİ' : tur === 'alacakli' ? 'ALACAKLI CARİ LİSTESİ' : 'MÜŞTERİ BAKİYE LİSTESİ'
  const semtler = useMemo(() => [...new Set((liste ?? []).map((x) => x.semt ?? 'Semtsiz'))].sort((a, b) => a.localeCompare(b, 'tr')), [liste])
  // Plasiyer, müşterinin semtine giden kişidir ('Semt – kullanıcı' sayfasından)
  const plAd = (x: Borclu) => (x.plasiyer_id && plasiyerler[x.plasiyer_id]) || ''
  const plListe = [...new Set((liste ?? []).map(plAd).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'))
  const [suz, setSuz] = useState<Partial<Record<Kolon, string>>>({})
  const uyar = (x: Borclu) => {
    const ad = buyuk(x.ad ?? '')
    if (!buyuk(suz.ad ?? '').split(/\s+/).every((k) => ad.includes(k))) return false
    if (rakam(suz.gsm ?? '') && !rakam(x.gsm ?? '').includes(rakam(suz.gsm!))) return false
    if (!buyuk(x.semt ?? 'Semtsiz').includes(buyuk(suz.semt ?? ''))) return false
    if (!tarih(x.son_satis ?? null).includes((suz.satis ?? '').trim()) || !tarih(x.son_odeme).includes((suz.odeme ?? '').trim())) return false
    const enAz = rakam((suz.bakiye ?? '').split(',')[0]) // 5.000 = 5000
    return !enAz || Math.abs(Number(x.bakiye)) >= Number(enAz)
  }
  const suzgecVar = !!semt || !!plasiyer || !!sozSuz || Object.values(suz).some((v) => v?.trim())
  const temizle = () => { setSuz({}); setSemt(''); setPlasiyer(''); setSozSuz('') }
  const gorunen = (liste ?? []).filter((x) => !semt || (x.semt ?? 'Semtsiz') === semt).filter((x) => !plasiyer || plAd(x) === plasiyer).filter(uyar)
    .filter((x) => { const d = sozler[x.musteri_id]?.durum; return !sozSuz || (sozSuz === 'soz' ? !!d && d !== 'odedi' : d === sozSuz) })
  const sozSay = (d: Soz['durum'][]) => Object.values(sozler).filter((x) => d.includes(x.durum)).length
  const toplam = gorunen.reduce((t, x) => t + Number(x.bakiye), 0)
  const disa = async (t: 'excel' | 'pdf') => {
    setHazirlaniyor(t)
    try { await (t === 'excel' ? excelIndir(gorunen, dosyaAdi() + ek) : pdfIndir(gorunen, dosyaAdi() + ek, pdfBaslik)) } catch (e) { setHata(hataMetni(e)) } finally { setHazirlaniyor('') }
  }
  const soz = (x: Borclu) => {
    const s = sozler[x.musteri_id]
    if (!s && Number(x.bakiye) <= 0) return null
    return <button className={`soz-dg ${s?.durum ?? ''}`} title={s?.notu ?? undefined} onClick={() => setSozAc(x)}>{!s ? '+ Söz yaz' : s.durum === 'odedi' ? '✓ Ödedi' : `${s.durum === 'bugun' ? 'Bugün' : tarih(s.tarih)} · ${tl(s.tutar)}${s.durum === 'gecikti' ? ' · tutmadı' : ''}`}</button>
  }
  return (
    <div className="sayfa">
      <div className="kart">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 20, margin: 0, flex: 1 }}>Müşteri Bakiyesi</h2>
          <div className="secim" style={{ minWidth: 260 }}>
            {([['borclu', 'Borçlular'], ['alacakli', 'Alacaklılar'], ['hepsi', 'Tümü']] as [BakiyeTuru, string][]).map(([k, a]) => <button key={k} className={tur === k ? 'acik' : ''} onClick={() => setTur(k)}>{a}</button>)}
          </div>
          <select className="giris-kutu" style={{ width: 'auto' }} value={semt} onChange={(e) => setSemt(e.target.value)} aria-label="Semt">
            <option value="">Tüm semtler</option>{semtler.map((b) => <option key={b}>{b}</option>)}
          </select>
          <select className="giris-kutu" style={{ width: 'auto' }} value={plasiyer} onChange={(e) => setPlasiyer(e.target.value)} aria-label="Plasiyer">
            <option value="">Tüm plasiyerler</option>{plListe.map((b) => <option key={b}>{b}</option>)}
          </select>
          {suzgecVar && <button className="dugme" onClick={temizle}>Filtreyi temizle</button>}
          <button className="dugme" onClick={yukle}>Yenile</button>
          <button className="dugme ana" disabled={!gorunen.length || !!hazirlaniyor} onClick={() => disa('excel')}>{hazirlaniyor === 'excel' ? 'Hazırlanıyor…' : `Excel (${dosyaAdi()})`}</button>
          <button className="dugme koyu" disabled={!gorunen.length || !!hazirlaniyor} onClick={() => disa('pdf')}>{hazirlaniyor === 'pdf' ? 'Hazırlanıyor…' : `PDF (${dosyaAdi()})`}</button>
        </div>
        <p style={{ margin: 0, color: '#5B6472', fontSize: 14 }}>Açılış bakiyesi, siparişler ve tahsilatlara göre. Borçlular: müşteri bize borçlu. Alacaklılar: fazla ödeme yapmış, bizden alacaklı. Büyükten küçüğe sıralı; dosya adı yarının tarihidir.</p>
        <div className="secim" style={{ maxWidth: 760 }} role="group" aria-label="Ödeme sözü">
          {([['', 'Hepsi'], ['bugun', `Bugün ödeyecek (${sozSay(['bugun'])})`], ['gecikti', `Sözünü tutmadı (${sozSay(['gecikti'])})`], ['soz', `Söz verenler (${sozSay(['bugun', 'gecikti', 'ileri'])})`]] as const).map(([k, a]) => <button key={k} className={sozSuz === k ? 'acik' : ''} onClick={() => setSozSuz(k)}>{a}</button>)}
        </div>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {!liste ? !hata && <p>Yükleniyor…</p> : (
          <table className="tablo bk-tablo">
            <thead><tr style={{ textAlign: 'left' }}><th>Müşteri adı</th><th>GSM</th><th>Semt</th><th>Son satış</th><th>Son ödeme</th><th style={{ textAlign: 'right' }}>Bakiye</th><th style={{ paddingLeft: 14 }}>Ödeme sözü</th></tr>
              <tr className="k-suz">{KOLON.map(([k, ad]) => <th key={k}><input className={`k-kutu ${suz[k]?.trim() ? 'k-suzulu' : ''}`} style={k === 'bakiye' ? { textAlign: 'right' } : undefined} placeholder={k === 'bakiye' ? 'En az' : k === 'satis' || k === 'odeme' ? 'Ara: 12.2026' : 'Ara'} aria-label={k === 'bakiye' ? 'En az bakiye' : `${ad} ara`} value={suz[k] ?? ''} onChange={(e) => setSuz((s) => ({ ...s, [k]: e.target.value }))} /></th>)}<th /></tr></thead>
            <tbody>
              <tr className="toplam-sr"><td>TOPLAMLAR ({gorunen.length} müşteri)</td><td /><td /><td /><td /><td style={{ textAlign: 'right' }}>{tl(toplam)}</td><td /></tr>
              {gorunen.map((x) => (
                <tr key={x.musteri_id}>
                  <td>{x.ad}</td><td><Tel no={x.gsm} bitisik /></td><td>{x.semt ?? ''}</td><td>{tarih(x.son_satis ?? null)}</td><td>{tarih(x.son_odeme)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: Number(x.bakiye) < 0 ? 'var(--yesil)' : 'var(--kirmizi)' }}>{tl(x.bakiye)}</td>
                  <td style={{ paddingLeft: 14 }}>{soz(x)}</td>
                </tr>
              ))}
              {gorunen.length === 0 && <tr><td colSpan={7} style={{ padding: 20, textAlign: 'center', color: '#5B6472' }}>Kayıt yok.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
      {sozAc && <SozPencere musteri={{ id: sozAc.musteri_id, ad: sozAc.ad, bakiye: Number(sozAc.bakiye) }} soz={sozler[sozAc.musteri_id]} kapat={() => setSozAc(null)} bitti={() => { setSozAc(null); sozYukle() }} />}
    </div>
  )
}
