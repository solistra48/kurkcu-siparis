import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { bakiyeGetir, dosyaAdi, excelIndir, pdfIndir, type Borclu } from '../lib/borclu'
import { sb } from '../lib/supabase'
import Tel from '../components/Tel'
import { hataMetni, tarih, tl } from '../lib/format'
import { sozleriGetir, type Soz } from '../lib/soz'
import SozPencere from '../components/SozPencere'
import './klasik.css'

// Sütun başlarındaki arama kutuları; hepsi birlikte süzer
const KOLON = [['ad', 'Müşteri adı'], ['gsm', 'GSM'], ['semt', 'Semt'], ['satis', 'Son satış'], ['odeme', 'Son ödeme'], ['bakiye', 'Bakiye'], ['durum', 'Durum']] as const
type Kolon = (typeof KOLON)[number][0]
const buyuk = (v: string) => v.trim().toLocaleUpperCase('tr-TR')
// B: müşteri bize borçlu, A: bizden alacaklı
const durumu = (x: Borclu) => (Number(x.bakiye) > 0 ? 'B' : 'A')
const para = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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
  const yukle = () => { setListe(null); setHata(''); bakiyeGetir('hepsi').then(setListe, (e) => setHata(hataMetni(e))); sozYukle() }
  useEffect(yukle, []) // eslint-disable-line react-hooks/exhaustive-deps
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
    if (!durumu(x).startsWith(buyuk(suz.durum ?? ''))) return false
    const enAz = rakam((suz.bakiye ?? '').split(',')[0]) // 5.000 = 5000
    return !enAz || Math.abs(Number(x.bakiye)) >= Number(enAz)
  }
  const suzgecVar = !!semt || !!plasiyer || !!sozSuz || Object.values(suz).some((v) => v?.trim())
  const temizle = () => { setSuz({}); setSemt(''); setPlasiyer(''); setSozSuz('') }
  const gorunen = (liste ?? []).filter((x) => !semt || (x.semt ?? 'Semtsiz') === semt).filter((x) => !plasiyer || plAd(x) === plasiyer).filter(uyar)
    .filter((x) => { const d = sozler[x.musteri_id]?.durum; return !sozSuz || (sozSuz === 'soz' ? !!d && d !== 'odedi' : d === sozSuz) })
  const sozSay = (d: Soz['durum'][]) => Object.values(sozler).filter((x) => d.includes(x.durum)).length
  const topla = (l: Borclu[]) => l.reduce((t, x) => t + Number(x.bakiye), 0)
  const borclular = gorunen.filter((x) => durumu(x) === 'B'), alacaklilar = gorunen.filter((x) => durumu(x) === 'A')
  // Dosyaya bir tek taraf yazılır: Durum'dan A süzülmüşse alacaklılar, yoksa borçlular. Diğer süzgeçler de geçerlidir
  const durum = buyuk(suz.durum ?? ''), alacakli = durum === 'A', cikacak = alacakli ? alacaklilar : borclular
  const dosya = dosyaAdi() + (alacakli ? '-alacakli' : '')
  // Az satır olsa da toplam satırı pencerenin en altında dursun diye araya boşluk konur
  const kay = useRef<HTMLDivElement>(null), bosluk = useRef<HTMLTableSectionElement>(null)
  useLayoutEffect(() => {
    const k = kay.current, b = bosluk.current
    if (!k || !b) return
    const ayarla = () => { b.style.display = 'none'; const h = k.clientHeight - k.firstElementChild!.getBoundingClientRect().height; b.style.display = h > 1 ? '' : 'none'; (b.firstElementChild as HTMLElement).style.height = `${Math.floor(h)}px` }
    ayarla()
    const o = new ResizeObserver(ayarla); o.observe(k)
    return () => o.disconnect()
  }, [liste, gorunen.length])
  const disa = async (t: 'excel' | 'pdf') => {
    setHazirlaniyor(t)
    try { await (t === 'excel' ? excelIndir(cikacak, dosya, alacakli ? 'Alacaklı Cari' : 'Borçlu Cari') : pdfIndir(cikacak, dosya, alacakli ? 'ALACAKLI CARİ LİSTESİ' : 'BORÇLU CARİ LİSTESİ')) } catch (e) { setHata(hataMetni(e)) } finally { setHazirlaniyor('') }
  }
  const soz = (x: Borclu) => {
    const s = sozler[x.musteri_id]
    if (!s && Number(x.bakiye) <= 0) return null
    return <button className={`soz-dg ${s?.durum ?? ''}`} title={s?.notu ?? undefined} onClick={() => setSozAc(x)}>{!s ? '+ Söz yaz' : s.durum === 'odedi' ? '✓ Ödedi' : `${s.durum === 'bugun' ? 'Bugün' : tarih(s.tarih)} · ${tl(s.tutar)}${s.durum === 'gecikti' ? ' · tutmadı' : ''}`}</button>
  }
  return (
    <div className="sayfa bk-sayfa">
      <div className="kart">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 20, margin: 0, flex: 1 }}>Müşteri Bakiyesi</h2>
          <div className="secim" style={{ minWidth: 260 }}>
            {([['', 'Tümü'], ['B', 'Borçlular'], ['A', 'Alacaklılar']] as const).map(([k, a]) => <button key={k} className={durum === k ? 'acik' : ''} onClick={() => setSuz((s) => ({ ...s, durum: k }))}>{a}</button>)}
          </div>
          <select className="giris-kutu" style={{ width: 'auto' }} value={semt} onChange={(e) => setSemt(e.target.value)} aria-label="Semt">
            <option value="">Tüm semtler</option>{semtler.map((b) => <option key={b}>{b}</option>)}
          </select>
          <select className="giris-kutu" style={{ width: 'auto' }} value={plasiyer} onChange={(e) => setPlasiyer(e.target.value)} aria-label="Plasiyer">
            <option value="">Tüm plasiyerler</option>{plListe.map((b) => <option key={b}>{b}</option>)}
          </select>
          {suzgecVar && <button className="dugme" onClick={temizle}>Filtreyi temizle</button>}
          <button className="dugme" onClick={yukle}>Yenile</button>
          <button className="dugme ana" disabled={!cikacak.length || !!hazirlaniyor} onClick={() => disa('excel')}>{hazirlaniyor === 'excel' ? 'Hazırlanıyor…' : `Excel · ${alacakli ? 'alacaklılar' : 'borçlular'} (${dosyaAdi()})`}</button>
          <button className="dugme koyu" disabled={!cikacak.length || !!hazirlaniyor} onClick={() => disa('pdf')}>{hazirlaniyor === 'pdf' ? 'Hazırlanıyor…' : `PDF · ${alacakli ? 'alacaklılar' : 'borçlular'} (${dosyaAdi()})`}</button>
        </div>
        <p style={{ margin: 0, color: '#5B6472', fontSize: 14 }}>Açılış bakiyesi, siparişler ve tahsilatlara göre. B: müşteri bize borçlu. A: fazla ödeme yapmış, bizden alacaklı. Excel ve PDF'e borçlular çıkar; Durum'dan A seçilirse alacaklılar çıkar. Dosya adı yarının tarihidir.</p>
        <div className="secim" style={{ maxWidth: 760 }} role="group" aria-label="Ödeme sözü">
          {([['', 'Hepsi'], ['bugun', `Bugün ödeyecek (${sozSay(['bugun'])})`], ['gecikti', `Sözünü tutmadı (${sozSay(['gecikti'])})`], ['soz', `Söz verenler (${sozSay(['bugun', 'gecikti', 'ileri'])})`]] as const).map(([k, a]) => <button key={k} className={sozSuz === k ? 'acik' : ''} onClick={() => setSozSuz(k)}>{a}</button>)}
        </div>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        {!liste ? !hata && <p>Yükleniyor…</p> : (
          <div className="bk-kay" ref={kay}><table className="tablo bk-tablo">
            <thead><tr style={{ textAlign: 'left' }}><th>Müşteri adı</th><th>GSM</th><th>Semt</th><th>Son satış</th><th>Son ödeme</th><th style={{ textAlign: 'right' }}>Bakiye</th><th>Ödeme sözü</th><th>Durum</th></tr>
              <tr className="k-suz">{KOLON.map(([k, ad]) => <Fragment key={k}>{k === 'durum' && <th />}<th><input className={`k-kutu ${suz[k]?.trim() ? 'k-suzulu' : ''}`} style={k === 'bakiye' ? { textAlign: 'right' } : undefined} placeholder={k === 'bakiye' ? 'En az' : k === 'durum' ? 'A / B' : 'Ara'} aria-label={k === 'bakiye' ? 'En az bakiye' : `${ad} ara`} value={suz[k] ?? ''} onChange={(e) => setSuz((s) => ({ ...s, [k]: e.target.value }))} /></th></Fragment>)}</tr></thead>
            <tbody>
              {gorunen.map((x) => (
                <tr key={x.musteri_id}>
                  <td>{x.ad?.toLocaleUpperCase('tr-TR')}</td><td><Tel no={x.gsm} bitisik /></td><td>{(x.semt ?? '').toLocaleUpperCase('tr-TR')}</td><td>{tarih(x.son_satis ?? null)}</td><td>{tarih(x.son_odeme)}</td>
                  <td className={`bk-tutar ${durumu(x)}`}>{para(Number(x.bakiye))}</td>
                  <td>{soz(x)}</td><td className={`bk-durum ${durumu(x)}`}>{durumu(x)}</td>
                </tr>
              ))}
              {gorunen.length === 0 && <tr><td colSpan={8} style={{ padding: 20, textAlign: 'center', color: '#5B6472' }}>Kayıt yok.</td></tr>}
            </tbody>
            <tbody ref={bosluk} aria-hidden="true"><tr className="bk-bosluk"><td colSpan={8} /></tr></tbody>
            <tfoot><tr className="toplam-sr"><td>TOPLAMLAR ({gorunen.length} müşteri)</td><td colSpan={4}><span className="bk-ozet"><span>Borç (B): <b className="b">{para(topla(borclular))}</b></span><span>Alacak (A): <b className="a">{para(Math.abs(topla(alacaklilar)))}</b></span></span></td><td style={{ textAlign: 'right' }}>{para(topla(gorunen))}</td><td /><td>{gorunen.length > 0 && (topla(gorunen) < 0 ? 'A' : 'B')}</td></tr></tfoot>
          </table></div>
        )}
      </div>
      {sozAc && <SozPencere musteri={{ id: sozAc.musteri_id, ad: sozAc.ad, bakiye: Number(sozAc.bakiye) }} soz={sozler[sozAc.musteri_id]} kapat={() => setSozAc(null)} bitti={() => { setSozAc(null); sozYukle() }} />}
    </div>
  )
}
