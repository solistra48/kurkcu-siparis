import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl, tarih, buyuk } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import MasrafDokumu from '../components/MasrafDokumu'

type Donem = { donem: string; siparis: number; ciro: number; nakit: number; kart_banka: number; veresiye: number; tahsilat: number; maliyet: number; maliyet_tam: boolean; masraf: number; gider: number }
type Veri = { kasa: { ad: string; cariden: number; satis: number }[]; belge: { ad: string; tutar: number }[]; donem: Donem[]; gider_var: boolean; alis_eksik: number }

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
const GUNLER = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt']
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const gunEkle = (g: string, n: number) => new Date(Date.parse(g) + n * 864e5).toISOString().slice(0, 10)
const ayIlk = (g: string) => g.slice(0, 8) + '01'
const aySon = (g: string) => { const [y, m] = g.split('-').map(Number); return `${g.slice(0, 8)}${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` }
const n = (x: unknown) => Number(x ?? 0)
const sag = { textAlign: 'right' as const }
const toplamSatir = { background: '#1F3350', color: '#fff', fontWeight: 700 }

export default function YonetimRaporu({ yonetici }: { yonetici: boolean }) {
  const [bas, setBas] = useState(bugun())
  const [bit, setBit] = useState(bugun())
  const [plasiyer, setPlasiyer] = useState<number | ''>('')
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [gruplama, setGruplama] = useState<'gun' | 'ay'>('gun')
  const [veri, setVeri] = useState<Veri | null>(null)
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('plasiyer').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setPlasiyerler(data ?? [])) }, [])
  useEffect(() => {
    setVeri(null); setHata('')
    sb.rpc('yonetim_raporu', { p_bas: bas, p_bit: bit, p_plasiyer: plasiyer || null, p_gruplama: gruplama }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else setVeri(data as Veri)
    })
  }, [bas, bit, plasiyer, gruplama])
  const aralik = (b: string, e: string, g: 'gun' | 'ay') => { setBas(b); setBit(e); setGruplama(g) }
  const b = bugun(), y = b.slice(0, 4)
  const gecenAy = ayIlk(gunEkle(ayIlk(b), -1))

  const donemAd = (d: string) => gruplama === 'ay' ? `${AYLAR[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : `${tarih(d)} ${GUNLER[new Date(d).getUTCDay()]}`
  const satirlar = (veri?.donem ?? []).filter((d) => gruplama === 'ay' || n(d.siparis) || n(d.tahsilat) || n(d.masraf) || n(d.gider) || bas === bit)
  const T = (k: keyof Donem) => (veri?.donem ?? []).reduce((t, d) => t + n(d[k]), 0)
  const kar = (d: { ciro: number; maliyet: number; masraf: number; gider: number }) => n(d.ciro) - n(d.maliyet) - n(d.masraf) - n(d.gider)
  const maliyetEksik = (veri?.alis_eksik ?? 0) > 0
  const kasaT = (k: 'cariden' | 'satis') => (veri?.kasa ?? []).reduce((t, x) => t + n(x[k]), 0)
  const baslik = `Yönetim Raporu ${tarih(bas)} – ${tarih(bit)}${plasiyer ? ' · ' + plasiyerler.find((p) => p.id === plasiyer)?.ad : ''}`

  const excel = () => veri && tabloExcel(`yonetim-raporu-${bas}-${bit}`, baslik,
    [gruplama === 'ay' ? 'Ay' : 'Gün', 'Sipariş', 'Ciro', 'Nakit satış', 'Kart / banka', 'Veresiye', 'Tahsilat', 'Alış maliyeti', 'Brüt kâr', 'Masraf', 'Resmi gider', 'Net kâr'],
    [...satirlar.map((d) => [donemAd(d.donem), d.siparis, n(d.ciro), n(d.nakit), n(d.kart_banka), n(d.veresiye), n(d.tahsilat), n(d.maliyet), n(d.ciro) - n(d.maliyet), n(d.masraf), n(d.gider), kar(d)]),
     ['TOPLAM', T('siparis'), T('ciro'), T('nakit'), T('kart_banka'), T('veresiye'), T('tahsilat'), T('maliyet'), T('ciro') - T('maliyet'), T('masraf'), T('gider'), T('ciro') - T('maliyet') - T('masraf') - T('gider')]])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kart">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
          <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
          <select className="giris-kutu" style={{ width: 'auto' }} value={plasiyer} onChange={(e) => setPlasiyer(Number(e.target.value) || '')} aria-label="Plasiyer">
            <option value="">Tümü</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}
          </select>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button className="dugme" onClick={() => print()}>Yazdır</button>
            <button className="dugme ana" disabled={!veri} onClick={excel}>Excel</button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="dugme" onClick={() => aralik(b, b, 'gun')}>Bugün</button>
          <button className="dugme" onClick={() => aralik(gunEkle(b, -1), gunEkle(b, -1), 'gun')}>Dün</button>
          <button className="dugme" onClick={() => aralik(ayIlk(b), b, 'gun')}>Bu Ay (Günlük)</button>
          <button className="dugme" onClick={() => aralik(gecenAy, aySon(gecenAy), 'gun')}>Geçen Ay (Günlük)</button>
          <button className="dugme" onClick={() => aralik(`${y}-01-01`, `${y}-12-31`, 'ay')}>Bu Yıl (Aylık)</button>
          <button className="dugme" onClick={() => aralik(`${Number(y) - 1}-01-01`, `${Number(y) - 1}-12-31`, 'ay')}>Geçen Yıl (Aylık)</button>
          <div className="secim" style={{ marginLeft: 'auto', minWidth: 180 }}>
            <button className={gruplama === 'gun' ? 'acik' : ''} onClick={() => setGruplama('gun')}>Gün Gün</button>
            <button className={gruplama === 'ay' ? 'acik' : ''} onClick={() => setGruplama('ay')}>Ay Ay</button>
          </div>
        </div>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!veri ? !hata && <p>Yükleniyor…</p> : <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16, alignItems: 'start' }}>
          <div className="kart">
            <h2 style={{ fontSize: 16, margin: 0 }}>Kasa Döküm Raporu</h2>
            <table className="liste">
              <thead><tr><th>Kasa</th><th style={sag}>Cariden</th><th style={sag}>Satış</th><th style={sag}>Toplam</th></tr></thead>
              <tbody>
                {veri.kasa.map((k) => <tr key={k.ad}><td>{k.ad}</td><td style={sag}>{tl(k.cariden)}</td><td style={sag}>{tl(k.satis)}</td><td style={{ ...sag, fontWeight: 600 }}>{tl(n(k.cariden) + n(k.satis))}</td></tr>)}
                <tr style={toplamSatir}><td>TOPLAMLAR</td><td style={sag}>{tl(kasaT('cariden'))}</td><td style={sag}>{tl(kasaT('satis'))}</td><td style={sag}>{tl(kasaT('cariden') + kasaT('satis'))}</td></tr>
              </tbody>
            </table>
            <small className="soluk">Cariden: siparişe bağlı olmayan tahsilat (eski borç ödemesi). Satış: teslimde alınan ödeme.</small>
          </div>
          <div className="kart">
            <h2 style={{ fontSize: 16, margin: 0 }}>Toplam Satış Raporu</h2>
            <table className="liste">
              <thead><tr><th>Belge türü</th><th style={sag}>Tutar</th></tr></thead>
              <tbody>
                {veri.belge.map((x) => <tr key={x.ad}><td>{x.ad}</td><td style={sag}>{tl(x.tutar)}</td></tr>)}
                <tr style={toplamSatir}><td>TOPLAMLAR</td><td style={sag}>{tl(veri.belge.reduce((t, x) => t + n(x.tutar), 0))}</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="kart">
          <h2 style={{ fontSize: 16, margin: 0 }}>{gruplama === 'ay' ? 'Aylık' : 'Günlük'} Satış ve Kârlılık</h2>
          {yonetici && (maliyetEksik || !veri.gider_var) && (
            <div className="uyari">
              {maliyetEksik && <div>Kâr hesabı eksik: {veri.alis_eksik} üründe alış fiyatı girilmemiş. Bu ürünlerin maliyeti 0 sayılıyor. Alış fiyatları Tanımlar → Stok Kartları'ndan girilir.</div>}
              {!veri.gider_var && <div>Resmi giderler (Arniva) henüz yüklenmedi. Yüklenince "Resmi gider" sütunu ve net kâr dolacak.</div>}
            </div>
          )}
          <div style={{ overflowX: 'auto' }}>
            <table className="liste">
              <thead><tr>
                <th>{gruplama === 'ay' ? 'Ay' : 'Gün'}</th><th style={sag}>Sipariş</th><th style={sag}>Ciro</th><th style={sag}>Nakit</th><th style={sag}>Kart / banka</th><th style={sag}>Veresiye</th><th style={sag}>Tahsilat</th>
                {yonetici && <><th style={sag}>Alış maliyeti</th><th style={sag}>Brüt kâr</th></>}<th style={sag}>Masraf</th>{yonetici && <><th style={sag}>Resmi gider</th><th style={sag}>Net kâr</th></>}
              </tr></thead>
              <tbody>
                {satirlar.map((d) => {
                  const k = kar(d)
                  return (
                    <tr key={d.donem}>
                      <td><b>{donemAd(d.donem)}</b></td><td style={sag}>{d.siparis || ''}</td><td style={{ ...sag, fontWeight: 700 }}>{tl(d.ciro)}</td>
                      <td style={sag}>{tl(d.nakit)}</td><td style={sag}>{tl(d.kart_banka)}</td><td style={sag}>{tl(d.veresiye)}</td><td style={sag}>{tl(d.tahsilat)}</td>
                      {yonetici && <><td style={sag}>{tl(d.maliyet)}{!d.maliyet_tam && <span title="Alış fiyatı eksik ürün var" style={{ color: 'var(--turuncu)' }}> *</span>}</td><td style={sag}>{tl(n(d.ciro) - n(d.maliyet))}</td></>}
                      <td style={sag}>{tl(d.masraf)}</td>
                      {yonetici && <><td style={sag}>{tl(d.gider)}</td><td style={{ ...sag, fontWeight: 700, color: k < 0 ? 'var(--kirmizi)' : 'var(--yesil)' }}>{tl(k)}</td></>}
                    </tr>
                  )
                })}
                {!satirlar.length && <tr><td colSpan={12} className="soluk">Bu aralıkta hareket yok.</td></tr>}
                <tr style={toplamSatir}>
                  <td>TOPLAM</td><td style={sag}>{T('siparis')}</td><td style={sag}>{tl(T('ciro'))}</td><td style={sag}>{tl(T('nakit'))}</td><td style={sag}>{tl(T('kart_banka'))}</td><td style={sag}>{tl(T('veresiye'))}</td><td style={sag}>{tl(T('tahsilat'))}</td>
                  {yonetici && <><td style={sag}>{tl(T('maliyet'))}</td><td style={sag}>{tl(T('ciro') - T('maliyet'))}</td></>}
                  <td style={sag}>{tl(T('masraf'))}</td>
                  {yonetici && <><td style={sag}>{tl(T('gider'))}</td><td style={sag}>{tl(T('ciro') - T('maliyet') - T('masraf') - T('gider'))}</td></>}
                </tr>
              </tbody>
            </table>
          </div>
          <small className="soluk">Ciro: teslim edilen siparişler (arıza kayıtları hariç). Net kâr = ciro − alış maliyeti − masraflar − resmi giderler. Gün gün görünümde hareket olmayan günler gizlenir.</small>
        </div>
        <MasrafDokumu bas={bas} bit={bit} plasiyer={plasiyer} baslik={baslik.replace('Yönetim Raporu ', '')} />
      </>}
    </div>
  )
}
