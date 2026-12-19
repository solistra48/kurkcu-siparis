import { useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl, tarih, saat } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import AlacakGrafigi from '../components/AlacakGrafigi'

type Satir = { id: number; zaman: string; musteri: string; musteri_id: number; plasiyer: string | null; yontem: string; pos: string | null; aciklama: string | null; tutar: number; durum: string; fis_no: number | null; satis: boolean }
type Veri = {
  liste: Satir[]; yontem: { yontem: string; pos: string; tutar: number; adet: number }[]
  kisi: { kisi: string; tutar: number; cariden: number; adet: number; musteri: number }[]
  ozet: { toplam: number; satis: number; cariden: number; indirim: number; veresiye: number; veresiye_musteri: number; cariden_musteri: number; onaysiz: number }
}
const YONTEM: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi kartı', havale: 'Banka / havale', cek: 'Çek / senet', indirim: 'İndirim', iade: 'Depozito iadesi' }
const DURUM: Record<string, string> = { islemde: 'Onay bekliyor', onaylandi: 'Onaylandı', muhasebelesti: 'Muhasebeleşti' }
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const n = (x: unknown) => Number(x ?? 0)
const sag = { textAlign: 'right' as const }

export default function TahsilatRaporu() {
  const [bas, setBas] = useState(bugun().slice(0, 8) + '01')
  const [bit, setBit] = useState(bugun())
  const [plasiyer, setPlasiyer] = useState<number | ''>('')
  const [yontem, setYontem] = useState('')
  const [tur, setTur] = useState('')
  const [q, setQ] = useState('')
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [veri, setVeri] = useState<Veri | null>(null)
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('plasiyer').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setPlasiyerler(data ?? [])) }, [])
  useEffect(() => {
    setVeri(null); setHata('')
    sb.rpc('tahsilat_raporu', { p_bas: bas, p_bit: bit, p_plasiyer: plasiyer || null, p_yontem: yontem || null, p_tur: tur || null }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else setVeri(data as Veri)
    })
  }, [bas, bit, plasiyer, yontem, tur])
  const liste = useMemo(() => (veri?.liste ?? []).filter((x) => !q.trim() || `${x.musteri} ${x.plasiyer ?? ''} ${x.aciklama ?? ''}`.toLocaleLowerCase('tr-TR').includes(q.trim().toLocaleLowerCase('tr-TR'))), [veri, q])
  const o = veri?.ozet
  const alacakDegisim = o ? n(o.veresiye) - n(o.cariden) : 0
  const excel = () => tabloExcel(`tahsilat-raporu-${bas}-${bit}`, `Tahsilat raporu ${tarih(bas)} – ${tarih(bit)}`,
    ['Tarih', 'Müşteri', 'Tahsilat yapan', 'Ödeme tipi', 'Banka / POS', 'Tür', 'Fiş', 'Açıklama', 'Durum', 'Tutar'],
    liste.map((x) => [`${tarih(x.zaman)} ${saat(x.zaman)}`, x.musteri, x.plasiyer ?? 'Merkez / ofis', YONTEM[x.yontem] ?? x.yontem, x.pos, x.satis ? 'Satışta' : 'Cariden', x.fis_no, x.aciklama, DURUM[x.durum] ?? x.durum, n(x.tutar)]))
  const Kutu = ({ baslik, deger, alt, renk }: { baslik: string; deger: string; alt?: string; renk?: string }) => (
    <div className="kart" style={{ gap: 4, padding: 14 }}>
      <span className="soluk" style={{ fontSize: 13 }}>{baslik}</span><b style={{ fontSize: 20, color: renk }}>{deger}</b>{alt && <small className="soluk">{alt}</small>}
    </div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kart">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
          <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
          <select className="giris-kutu" style={{ width: 'auto' }} value={plasiyer} onChange={(e) => setPlasiyer(Number(e.target.value) || '')} aria-label="Tahsilat yapan">
            <option value="">Tahsilat yapan: hepsi</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
          </select>
          <select className="giris-kutu" style={{ width: 'auto' }} value={yontem} onChange={(e) => setYontem(e.target.value)} aria-label="Ödeme tipi">
            <option value="">Bütün ödeme tipleri</option>{Object.entries(YONTEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="giris-kutu" style={{ width: 'auto' }} value={tur} onChange={(e) => setTur(e.target.value)} aria-label="Tür">
            <option value="">Satışta + cariden</option><option value="satis">Sadece satışta alınan</option><option value="cari">Sadece cariden (eski borç)</option>
          </select>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button className="dugme" onClick={() => print()}>Yazdır</button>
            <button className="dugme ana" disabled={!liste.length} onClick={excel}>Excel</button>
          </div>
        </div>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!veri || !o ? !hata && <p>Yükleniyor…</p> : <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          <Kutu baslik="Toplam tahsilat" deger={tl(o.toplam)} alt={`${veri.liste.length} işlem`} />
          <Kutu baslik="Satışta alınan" deger={tl(o.satis)} alt="teslim sırasında" />
          <Kutu baslik="Eski borçtan (cariden)" deger={tl(o.cariden)} alt={`${o.cariden_musteri} müşteri ödedi`} />
          <Kutu baslik="Verilen veresiye" deger={tl(o.veresiye)} alt={`${o.veresiye_musteri} müşteriye`} />
          <Kutu baslik="Piyasadaki alacak" deger={`${alacakDegisim > 0 ? '+' : ''}${tl(alacakDegisim)}`} renk={alacakDegisim > 0 ? 'var(--kirmizi)' : 'var(--yesil)'}
            alt={alacakDegisim > 0 ? 'veresiye, tahsilattan fazla: alacak büyüyor' : 'tahsilat, veresiyeden fazla: alacak eriyor'} />
          {n(o.onaysiz) > 0 && <Kutu baslik="Onay bekleyen" deger={tl(o.onaysiz)} alt="Günlük Kasa'da onaylanmadı" renk="var(--turuncu)" />}
          {n(o.indirim) > 0 && <Kutu baslik="İndirim" deger={tl(o.indirim)} alt="toplama katılmadı" />}
        </div>
        <AlacakGrafigi bas={bas} bit={bit} plasiyer={plasiyer || null} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16, alignItems: 'start' }}>
          <div className="kart">
            <h2 style={{ fontSize: 16, margin: 0 }}>Tahsilat yapana göre</h2>
            <table className="liste">
              <thead><tr><th>Kim</th><th style={sag}>İşlem</th><th style={sag}>Müşteri</th><th style={sag}>Eski borçtan</th><th style={sag}>Toplam</th></tr></thead>
              <tbody>{veri.kisi.map((k) => <tr key={k.kisi}><td><b>{k.kisi}</b></td><td style={sag}>{k.adet}</td><td style={sag}>{k.musteri}</td><td style={sag}>{tl(k.cariden)}</td><td style={{ ...sag, fontWeight: 700 }}>{tl(k.tutar)}</td></tr>)}
                {!veri.kisi.length && <tr><td colSpan={5} className="soluk">Kayıt yok.</td></tr>}</tbody>
            </table>
            <small className="soluk">"Eski borçtan" yüksek olan kişi, veresiye müşterilerden en çok parayı toplayan kişidir.</small>
          </div>
          <div className="kart">
            <h2 style={{ fontSize: 16, margin: 0 }}>Ödeme tipine göre</h2>
            <table className="liste">
              <thead><tr><th>Ödeme tipi</th><th>Banka / POS</th><th style={sag}>İşlem</th><th style={sag}>Tutar</th></tr></thead>
              <tbody>{veri.yontem.map((y) => <tr key={y.yontem + y.pos}><td>{YONTEM[y.yontem] ?? y.yontem}</td><td>{y.pos}</td><td style={sag}>{y.adet}</td><td style={{ ...sag, fontWeight: 700 }}>{tl(y.tutar)}</td></tr>)}
                {!veri.yontem.length && <tr><td colSpan={4} className="soluk">Kayıt yok.</td></tr>}</tbody>
            </table>
          </div>
        </div>
        <div className="kart">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <h2 style={{ fontSize: 16, margin: 0, flex: 1 }}>Tahsilatlar</h2>
            <input className="giris-kutu" style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Müşteri, kişi ya da açıklama ara" />
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="liste">
              <thead><tr><th>Tarih</th><th>Müşteri</th><th>Tahsilat yapan</th><th>Ödeme tipi</th><th>Banka / POS</th><th>Tür</th><th>Açıklama</th><th>Durum</th><th style={sag}>Tutar</th></tr></thead>
              <tbody>
                {liste.map((x) => (
                  <tr key={x.id}>
                    <td>{tarih(x.zaman)} <small className="soluk">{saat(x.zaman)}</small></td><td><b>{x.musteri}</b></td><td>{x.plasiyer ?? 'Merkez / ofis'}</td>
                    <td>{YONTEM[x.yontem] ?? x.yontem}</td><td>{x.pos ?? ''}</td>
                    <td>{x.satis ? <span className="etiket">Satışta{x.fis_no ? ` · fiş ${x.fis_no}` : ''}</span> : <span className="etiket mavi">Cariden</span>}</td>
                    <td>{x.aciklama}</td><td style={{ color: x.durum === 'islemde' ? 'var(--turuncu)' : undefined }}>{DURUM[x.durum] ?? x.durum}</td>
                    <td style={{ ...sag, fontWeight: 700 }}>{tl(x.tutar)}</td>
                  </tr>
                ))}
                {!liste.length && <tr><td colSpan={9} className="soluk">Veri bulunamadı.</td></tr>}
                <tr style={{ background: '#1F3350', color: '#fff', fontWeight: 700 }}><td colSpan={8}>TOPLAM</td><td style={sag}>{tl(liste.filter((x) => x.yontem !== 'indirim').reduce((t, x) => t + n(x.tutar), 0))}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </>}
    </div>
  )
}
