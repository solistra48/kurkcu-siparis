import { bankaBos, bankaUyar } from '../lib/bankaUyari'
import { benzerSor, istekBitti, istekNo } from '../lib/istek'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { aramaMetni, tl, saat, adSoyad, hataMetni, telefonGoster, buyuk } from '../lib/format'
import { bugunIst, eskiTaslaklariAt, hesapTaslagi, oku as sakliOku, sayimTaslagi, sil as sakliSil, yaz as sakliYaz } from '../lib/depoKuyruk'
import { gonder, sonHali, sonHaliYaz } from '../lib/gonder'
import { useTaslak } from '../lib/useTaslak'
import { enterleIlerle } from '../lib/tus'
import { useGunDonumu } from '../lib/gunDonumu'
import { avansTopla, bankali, gunAvansi, yontemCoz, type Avans } from '../lib/avans'
import { paraTopla } from '../lib/hesapla'
import { DepoOklu, kontrolSonucu, type Kontrol, type OkluUrun } from '../components/DepoKontrol'
import { DUKKAN, MERKEZ_DEPO } from '../lib/merkez'
import { aksamHesabi, type Aksam } from '../lib/aksamHesabi'
import MasrafOnayKutusu from '../components/MasrafOnayKutusu'
import AvansListesi from '../components/AvansListesi'
import EksiStok from '../components/EksiStok'
import TopluHesap from '../components/TopluHesap'
import GunSeridi, { type KasaOzet } from '../components/GunSeridi'
import Depolar, { type DepoBolum } from './Depolar'
import DepoRapor, { HER_AKSAM, SECMELI } from '../components/DepoRapor'
import './klasik.css'

type Satir = { plasiyer_id: number; personel: string; ciro: number; nakit: number; banka: number; cek: number; indirim: number; pos: Record<string, number>; siparisten_tahsil: number; veresiye: number; cariden_tahsil: number; toplam_tahsilat: number; balans: number; masraf: number; teslim_nakit: number; fazla?: number }
type KasaHesap = { devir: number; devir_gunu: string | null; nakit_giren: number; nakit_masraf: number; olmasi_gereken: number; sayilan: number | null; kupurler: Record<string, number> | null; kapandi: string | null; dukkan_nakit: number; plasiyer_hesap: number; diger_giris: number; diger_cikis: number }
type Masraf = { id: number; zaman: string; aciklama: string | null; tutar: number; odeme: string; plasiyer_id: number | null; kalem: { ad: string } | null; plasiyer: { ad: string } | null }

const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const sayi = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const KUPURLER = [200, 100, 50, 20, 10, 5]
const odemeAd: Record<string, string> = { kasadan_nakit: 'Kasadan nakit', kart: 'Kart', plasiyer_odedi: 'Plasiyer ödedi' }

export default function Kasa({ ilkGun, tupHesabi, siparisler }: { siparisler: () => void; ilkGun?: string; tupHesabi: () => void }) {
  const [gun, setGun] = useState(/^\d{4}-\d\d-\d\d$/.test(ilkGun ?? '') ? ilkGun! : bugun())
  useGunDonumu([gun], setGun, 5) // gece yarısından sonra süren akşam hesabı dünün gününde kalsın
  const [depo, setDepo] = useState<number | ''>('')
  const [depolar, setDepolar] = useState<{ id: number; ad: string }[]>([])
  const [poslar, setPoslar] = useState<string[]>([])
  const [satirlar, setSatirlar] = useState<Satir[] | null>(null)
  const [hesap, setHesap] = useState<KasaHesap | null>(null)
  const [masraflar, setMasraflar] = useState<Masraf[]>([])
  const [aksam, setAksam] = useState<(Aksam<Satir, Masraf> & { gun: string }) | null>(null) // akşam hesabı: yalnız hesabı alınanlar
  const [hata, setHata] = useState('')
  const [tahsilatAcik, setTahsilatAcik] = useState(false)
  const [depoAcik, setDepoAcik] = useState<DepoBolum | null>(null) // depo tablosu sayfadan çıkmadan burada açılır
  const depoAc = (b: DepoBolum) => setDepoAcik((a) => (a === b ? null : b))
  const [kasaOzet, setKasaOzet] = useState<KasaOzet | null>(null)
  const [kasaAcik, setKasaAcik] = useState(() => localStorage.getItem('kasa_hesabi') === '1')
  const kasaAcKapa = () => setKasaAcik((a) => { localStorage.setItem('kasa_hesabi', a ? '0' : '1'); return !a })

  useEffect(() => {
    sb.from('depo').select('id, ad').eq('tur', 'plasiyer').eq('aktif', true).order('ad').then(({ data }) => setDepolar(data ?? []))
    sb.from('pos').select('ad').eq('aktif', true).order('id').then(({ data }) => setPoslar((data ?? []).map((p) => p.ad)))
  }, [])

  const sira = useRef(0) // tarih hızlı değişince geç gelen eski günün rakamı yazılmasın
  const yukle = useCallback(async () => {
    const no = ++sira.current
    setHata('')
    const [r, k, m] = await Promise.all([
      sb.rpc('gunluk_kasa', { p_gun: gun }),
      sb.rpc('kasa_hesabi', { p_gun: gun }),
      sb.from('masraf').select('id, zaman, aciklama, tutar, odeme, plasiyer_id, kalem:masraf_kalemi(ad), plasiyer:plasiyer_id(ad)').eq('gun', gun).order('zaman'),
    ])
    if (no !== sira.current) return
    const e = r.error ?? k.error ?? m.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setSatirlar((r.data ?? []) as Satir[])
    setHesap(((k.data ?? []) as KasaHesap[])[0] ?? null)
    setMasraflar((m.data ?? []) as unknown as Masraf[])
    try { const a = await aksamHesabi(gun, (r.data ?? []) as Satir[], (m.data ?? []) as unknown as Masraf[]); if (no === sira.current) setAksam({ gun, ...a }) }
    catch (x) { if (no !== sira.current) return; setAksam(null); hataKaydet(x); setHata(hataMetni(x)) }
  }, [gun])
  useEffect(() => { yukle() }, [yukle])
  const [acilan, setAcilan] = useState<string[]>([]) // kapandıktan sonra değişen, yeniden kapatılmayı bekleyen günler
  useEffect(() => { sb.from('kasa_gunu').select('gun').not('degisti', 'is', null).is('kapandi', null).order('gun').then(({ data }) => setAcilan((data ?? []).map((x) => x.gun as string))) }, [hesap])

  const [bilgi, setBilgi] = useState<HesapBilgi>(BOS_BILGI) // hesabı alınanlar ve depo sayımları
  const kutular = bilgi.kutu
  const [acId, setAcId] = useState<number | null>(null)
  const [acToplu, setAcToplu] = useState(false) // "gün vermedi" uyarısından: bu günün hesabı alınmış olsa da önceki açık günler
  const acildi = useCallback(() => { setAcId(null); setAcToplu(false) }, [])
  useEffect(() => setBilgi(BOS_BILGI), [gun])
  const hesapSil = async (id: number) => {
    if (!confirm('Bu hesap teslimi silinsin mi?')) return
    const { error } = await sb.from('hesap_teslim').delete().eq('id', id)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setBilgi((x) => ({ ...x, yenile: x.yenile + 1 })); void yukle() }
  }
  const gorunen = (satirlar ?? []).filter((s) => Number(s.ciro) || Number(s.toplam_tahsilat) || Number(s.indirim) || Number(s.masraf))
  const listelenen = satirlar ?? [] // bütün personel, MAVA'daki gibi; depo seçimi yalnız alttaki Stok Raporu'nu açar
  const toplam = (k: keyof Satir) => gorunen.reduce((x, s) => x + Number(s[k] ?? 0), 0)
  const posToplam = (ad: string) => gorunen.reduce((x, s) => x + Number(s.pos?.[ad] ?? 0), 0)
  const renk = (n: number) => (n < 0 ? 'var(--kirmizi)' : n > 0 ? 'var(--yesil-yazi)' : undefined)

  return (
    <div className="klasik">
      <div className="k-baslik">Günlük Kasa</div>
      <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <GunSeridi gun={gun} tetik={bilgi} depoAcik={depoAcik} depoAc={depoAc} siparislere={siparisler} kasa={hesap && kasaOzet} kasaAcik={kasaAcik} kasaAc={kasaAcKapa} />
        <div style={{ display: 'flex', gap: 0, flexWrap: 'wrap', alignItems: 'center' }}>
          <select className="k-kutu" style={{ width: 190 }} value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')} aria-label="Depo">
            <option value="">ANA DEPO (Tümü)</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
          </select>
          <input className="k-kutu" style={{ width: 165 }} type="date" value={gun} onChange={(e) => setGun(e.target.value)} aria-label="Tarih" />
          <button className="k-btn kirmizi" style={{ height: 33 }} onClick={yukle}>Ara</button>
          <div style={{ marginLeft: 'auto', display: 'flex', flexWrap: 'wrap', gap: 6 }}><AvansListesi gun={gun} tetik={satirlar} /><EksiStok gun={gun} tetik={bilgi} bitti={() => setBilgi((x) => ({ ...x, yenile: x.yenile + 1 }))} /><button className="k-btn beyaz" style={{ height: 33 }} aria-expanded={depoAcik === 'ana'} onClick={() => depoAc('ana')}>Ana Depo Kontrol {depoAcik === 'ana' ? '▲' : '▼'}</button><button className="k-btn beyaz" style={{ height: 33 }} onClick={tupHesabi}>Günlük Tüp Hesabı</button><button className="k-btn mavi" style={{ height: 33 }} onClick={() => setTahsilatAcik(true)}>+ Tahsilat Ekle</button></div>
        </div>
        {hata && <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>}
        {acilan.filter((g) => g !== gun).map((g) => <div key={g} className="k-mesaj hata" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}><span><b>{new Date(g).toLocaleDateString('tr-TR')}</b> kasası kapandıktan sonra değişti, yeniden kapatılması gerekiyor.</span><button className="k-btn beyaz" onClick={() => setGun(g)}>O Güne Git</button></div>)}

        {depoAcik && gun && <Depolar key={`${gun}-${depoAcik}`} ilkGun={gun} bolum={depoAcik} kapat={() => setDepoAcik(null)} degisti={() => setBilgi((x) => ({ ...x, yenile: x.yenile + 1 }))} />}
        {hesap && aksam?.gun === gun && <KasaBolumu aksam={aksam} gun={gun} hesap={hesap} masraflar={masraflar} yenile={yukle} poslar={poslar} acik={kasaAcik} bildir={setKasaOzet} />}
        <div style={{ overflowX: 'auto', background: 'var(--kart)' }}>
          <table className="k-tablo kasa hesapli">
            <thead><tr>
              <th>PERSONEL</th><th>CİRO</th><th>NAKİT</th><th>BANKA</th><th>ÇEK SENET</th><th>İNDİRİM</th>
              {poslar.map((p) => <th key={p}>{p.toLocaleUpperCase('tr-TR')}</th>)}
              <th>SİPARİŞTEN TAHSİL EDİLEN</th><th>SİPARİŞTEN VERESİYE VERİLEN</th><th>CARİDEN TAHSİL</th><th>TOPLAM TAHSİLAT</th><th>BALANS</th><th>PLASİYER MASRAFI</th><th>TESLİM EDECEĞİ NAKİT</th><th>TESLİM ETTİĞİ</th><th>DEPO SAYIMI</th><th>HESAP</th>
            </tr></thead>
            <tbody>
              {listelenen.map((s) => (
                <tr key={s.plasiyer_id} className={depo && bilgi.depo[s.plasiyer_id]?.id === depo ? 'depolu' : undefined}>
                  <td>{kutular[s.plasiyer_id] ? <button className="hk-ad" onClick={() => setAcId(s.plasiyer_id)}><HesapKutu k={kutular[s.plasiyer_id]} />{s.personel.toLocaleUpperCase('tr-TR')}</button> : s.personel.toLocaleUpperCase('tr-TR')}</td><td>{sayi(s.ciro)}</td><td>{sayi(s.nakit)}</td><td>{sayi(s.banka)}</td><td>{sayi(s.cek)}</td><td>{sayi(s.indirim)}</td>
                  {poslar.map((p) => <td key={p}>{sayi(s.pos?.[p])}</td>)}
                  <td>{sayi(s.siparisten_tahsil)}</td><td>{sayi(s.veresiye)}</td><td>{sayi(s.cariden_tahsil)}{Number(s.fazla) > 0 && <small className="avans">teslimde {sayi(s.fazla)}</small>}</td><td>{sayi(s.toplam_tahsilat)}{bilgi.avans[s.plasiyer_id] > 0 && <small className="avans">avans {sayi(bilgi.avans[s.plasiyer_id])}</small>}</td>
                  <td style={{ color: renk(Number(s.balans)), fontWeight: 700 }}>{sayi(s.balans)}</td>
                  <td style={{ color: Number(s.masraf) ? 'var(--kirmizi-yazi)' : undefined }}>{sayi(s.masraf)}</td><td style={{ fontWeight: 700 }}>{sayi(s.teslim_nakit)}</td>
                  <HesapHucreleri id={s.plasiyer_id} b={bilgi} gun={gun} nakit={Number(s.teslim_nakit)} ac={setAcId} topluAc={(id) => { setAcToplu(true); setAcId(id) }} sil={hesapSil} yenile={() => setBilgi((x) => ({ ...x, yenile: x.yenile + 1 }))} />
                </tr>
              ))}
              {satirlar && listelenen.length === 0 && <tr><td colSpan={16 + poslar.length} style={{ textAlign: 'center' }}>Bu gün için kayıt yok</td></tr>}
            </tbody>
            {listelenen.length > 0 && <tfoot><tr>
              <td>TOPLAMLAR</td><td>{sayi(toplam('ciro'))}</td><td>{sayi(toplam('nakit'))}</td><td>{sayi(toplam('banka'))}</td><td>{sayi(toplam('cek'))}</td><td>{sayi(toplam('indirim'))}</td>
              {poslar.map((p) => <td key={p}>{sayi(posToplam(p))}</td>)}
              <td>{sayi(toplam('siparisten_tahsil'))}</td><td>{sayi(toplam('veresiye'))}</td><td>{sayi(toplam('cariden_tahsil'))}</td><td>{sayi(toplam('toplam_tahsilat'))}</td><td>{sayi(toplam('balans'))}</td><td>{sayi(toplam('masraf'))}</td><td>{sayi(toplam('teslim_nakit'))}</td><td>{sayi(listelenen.flatMap((s) => bilgi.alinan[s.plasiyer_id] ?? []).reduce((t, x) => t + Number(x.tutar), 0))}</td><td /><td />
            </tr></tfoot>}
          </table>
        </div>
        {depo && <DepoStok key={`${depo}-${gun}`} depo={depo} ad={depolar.find((d) => d.id === depo)?.ad ?? ''} gun={gun} tetik={bilgi} />}
        <div className="hk-aciklama">{(Object.keys(KUTU_AD) as Renk[]).map((r) => <span key={r}><HesapKutu k={{ renk: r, kapali: r === 'yesil', yazi: '' }} />{KUTU_AD[r]}</span>)}<span>✓ hesabı kapatıldı</span></div>
        <span style={{ fontSize: 12, color: 'var(--baslik)' }}>Ciro = o gün teslim edilen siparişler. Veresiye her siparişte ayrı hesaplanır. Cariden tahsil = müşterinin eski borcundan alınan; teslimde sipariş tutarından fazla alınan da buraya yazılır ("teslimde" olarak gösterilir). Balans = toplam tahsilat − ciro = cariden tahsil − veresiye. Teslim edeceği nakit = nakit tahsilat − plasiyerin cebinden ödediği masraf. Hesap alınana kadar günler birikir, toplu alınır; rakamlar kendi gününde kalır, nakit alındığı akşamın kasasına girer.</span>

        <PlasiyerHesaplari gun={gun} yenile={yukle} bildir={setBilgi} acId={acId} acToplu={acToplu} acildi={acildi} tetik={bilgi.yenile} />
      </div>
      {tahsilatAcik && <TahsilatPencere taslakAd={`ofisTaslak:tahsilat:${gun}`} kapat={() => setTahsilatAcik(false)} bitti={() => { setTahsilatAcik(false); yukle() }} />}
    </div>
  )
}

// Depo seçilince MAVA'daki Stok Raporu: devirden kalana dolu stok
type StokSatir = { urun_id: number; urun: string; devir: number; giren: number; transfer_giren: number; transfer_cikan: number; zayi: number; satilan: number; kalan: number }
const STOK_KOLON: [string, (x: StokSatir) => string | number][] = [
  ['STOK ADI', (x) => x.urun], ['DEVİR', (x) => x.devir], ['GİREN MİKTAR', (x) => x.giren], ['TRANSFER GİREN MİKTAR', (x) => x.transfer_giren], ['TOPLAM GİREN MİKTAR', (x) => x.giren + x.transfer_giren],
  ['TRANSFER ÇIKAN MİKTAR', (x) => x.transfer_cikan], ['ZAYİ ÇIKAN MİKTAR', (x) => x.zayi], ['SATILAN MİKTAR', (x) => x.satilan], ['TOPLAM ÇIKAN MİKTAR', (x) => x.transfer_cikan + x.zayi + x.satilan], ['KALAN DEVİR', (x) => x.kalan],
]
function DepoStok({ depo, ad, gun, tetik }: { ad: string; depo: number; gun: string; tetik: unknown }) {
  const [v, setV] = useState<StokSatir[] | null>(null)
  const [hata, setHata] = useState('')
  const [suz, setSuz] = useState<Record<number, string>>({})
  const [sirala, setSirala] = useState<{ k: number; ters: boolean } | null>(null) // başlangıçta ürün sırası
  useEffect(() => {
    let iptal = false
    sb.rpc('depo_stok_raporu', { p_gun: gun, p_depo: depo }).then(({ data, error }) => {
      if (iptal) return
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setHata(''); setV(data as StokSatir[]) }
    })
    return () => { iptal = true }
  }, [depo, gun, tetik])
  const kucuk = (x: string) => x.toLocaleLowerCase('tr-TR')
  const l = (v ?? []).filter((x) => STOK_KOLON.every(([, f], i) => !suz[i]?.trim() || (i ? String(f(x)) === suz[i].trim() : kucuk(String(f(x))).includes(kucuk(suz[i].trim())))))
  if (sirala) l.sort((a, b) => { const f = STOK_KOLON[sirala.k][1], x = f(a), y = f(b); return (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'tr')) * (sirala.ters ? -1 : 1) })
  return (
    <section>
      <h3 className="stok-baslik">Stok Raporu · {ad}</h3>
      {hata ? <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div> : <div style={{ overflowX: 'auto', background: 'var(--kart)' }}>
        <table className="k-tablo kasa stok-rapor">
          <thead><tr>{STOK_KOLON.map(([ad], i) => <th key={ad} aria-sort={sirala?.k === i ? (sirala.ters ? 'descending' : 'ascending') : undefined}><button onClick={() => setSirala((s) => ({ k: i, ters: s?.k === i ? !s.ters : i > 0 }))}>{ad}{sirala?.k === i ? (sirala.ters ? ' ▼' : ' ▲') : ''}</button></th>)}</tr>
            <tr className="suz">{STOK_KOLON.map(([ad], i) => <th key={ad}><input placeholder="Ara" aria-label={`${ad} ara`} value={suz[i] ?? ''} onChange={(e) => setSuz((x) => ({ ...x, [i]: e.target.value }))} /></th>)}</tr></thead>
          <tbody>
            {l.map((x) => <tr key={x.urun_id}>{STOK_KOLON.map(([ad, f], i) => { const n = f(x); return <td key={ad} style={typeof n === 'number' && n < 0 ? { color: 'var(--kirmizi)' } : undefined}>{i === 9 ? <b>{n.toLocaleString('tr-TR')}</b> : n.toLocaleString('tr-TR')}</td> })}</tr>)}
            {!l.length && <tr><td colSpan={10} style={{ textAlign: 'center' }}>{!v ? 'Yükleniyor…' : v.length ? 'Aramaya uyan stok yok' : 'Bu depoda stok kaydı yok'}</td></tr>}
          </tbody>
        </table>
      </div>}
    </section>
  )
}

function KasaBolumu({ gun, hesap: gelen, masraflar, yenile, aksam, poslar, acik, bildir }: { aksam: Aksam<Satir, Masraf>; acik: boolean; bildir: (o: KasaOzet) => void; gun: string; hesap: KasaHesap; masraflar: Masraf[]; yenile: () => void; poslar: string[] }) {
  // Yazılan kasa açılışı, kaydı beklemeden bütün hesaba girer; hemen Günü Kapat'a basılsa da devir doğru olur
  const [acilis, setAcilis] = useState<string | null>(null)
  const acilisTutar = acilis == null ? null : paraTopla(acilis) ?? 0
  const devir = acilisTutar != null && acilisTutar >= 0 ? acilisTutar : Number(gelen.devir)
  const hesap: KasaHesap = devir === Number(gelen.devir) ? gelen : { ...gelen, devir, olmasi_gereken: Number(gelen.olmasi_gereken) - Number(gelen.devir) + devir }
  useEffect(() => setAcilis(null), [gelen.devir, gun])
  const [bankaTaslak, setBanka, bankaSifirla] = useTaslak<string | null>(`banka:${gun}`, null)
  const [bankaKayit, setBankaKayit] = useState('')
  const [degisti, setDegisti] = useState<string | null>(null) // kapandıktan sonra değişiklik oldu
  const banka = hesap.kapandi ? bankaKayit : bankaTaslak ?? bankaKayit
  useEffect(() => {
    sb.from('kasa_gunu').select('bankaya_yatan, degisti').eq('gun', gun).maybeSingle().then(({ data }) => {
      setBankaKayit(data && Number(data.bankaya_yatan) ? String(data.bankaya_yatan).replace('.', ',') : ''); setDegisti(data?.degisti ?? null)
    })
  }, [gun, hesap.kapandi])
  const bankaTutar = paraTopla(banka) || 0
  const personel = aksam.personel.filter((p) => Number(p.ciro) || Number(p.toplam_tahsilat) || Number(p.indirim) || Number(p.masraf) || Number(p.nakit)), avans = aksam.avans
  const kartToplam = personel.reduce((x, p) => x + poslar.reduce((y, ad) => y + Number(p.pos?.[ad] ?? 0), 0) + Number(p.banka ?? 0), 0)
  const kalmasiGereken = Number(hesap.olmasi_gereken) - bankaTutar
  const bankaKaydet = async () => {
    if (bankaTaslak == null) return
    const { error } = await sb.from('kasa_gunu').upsert({ gun, devir: hesap.devir, bankaya_yatan: bankaTutar }, { onConflict: 'gun' })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setBankaKayit(banka); bankaSifirla() }
  }
  const [kalemler, setKalemler] = useState<{ id: number; ad: string }[]>([])
  const [m, setM] = useTaslak(`masraf:${gun}`, { kalem_id: '', aciklama: '', tutar: '', odeme: 'kasadan_nakit', plasiyer_id: '' })
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [kupurTaslak, setKupur, kupurSifirla] = useTaslak<Record<string, number> | null>(`kupur:${gun}`, null)
  const kupur = useMemo(() => (hesap.kapandi ? null : kupurTaslak) ?? hesap.kupurler ?? {}, [hesap.kapandi, hesap.kupurler, kupurTaslak])
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('masraf_kalemi').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setKalemler(data ?? []))
    sb.from('plasiyer').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setPlasiyerler(data ?? [])) }, [])

  const sayilan = useMemo(() => KUPURLER.reduce((x, k) => x + k * (kupur[String(k)] ?? 0), 0), [kupur])
  const kapali = !!hesap.kapandi
  const nakitGiren = Number(hesap.olmasi_gereken) - Number(hesap.devir)
  const fark = Math.round((sayilan - nakitGiren) * 100) / 100
  const sayildi = kapali || Object.values(kupur).some((n) => n > 0)
  const [durumRenk, durum] = !sayildi ? ['bekle', 'Kasa henüz sayılmadı'] : Math.abs(fark) < 5 ? ['iyi', `✓ Kasa tutuyor${fark ? ` (${sayi(Math.abs(fark))} ₺ bozukluk)` : ''}`] // bozuk para sayılmaz
     : fark < 0 ? ['acikvar', `Kasada ${sayi(-fark)} ₺ açık var`] : ['fazla', `Kasada ${sayi(fark)} ₺ fazla var`]
  const ozet = `${durum}${kapali ? ` · kapandı ${saat(hesap.kapandi)}` : ''}`
  useEffect(() => bildir({ renk: durumRenk, yazi: ozet }), [durumRenk, ozet, bildir])
  const kasaKalan = Number(hesap.devir) + sayilan - bankaTutar

  // Programın ilk günü: kasadaki para devir olarak bir kere yazılır. Kapanmış gün ya da başka günde açılış varsa kutu çıkmaz.
  const [acilisVar, setAcilisVar] = useState(false)
  useEffect(() => {
    setAcilisVar(false)
    let iptal = false
    sb.from('kasa_gunu').select('gun').neq('gun', gun).or('kapandi.not.is.null,devir.neq.0').limit(1).then(({ data, error }) => { if (!iptal) setAcilisVar(!error && !data?.length) })
    return () => { iptal = true }
  }, [gun, hesap.kapandi])
  const acilisKaydet = async () => {
    if (acilis == null || acilisTutar == null) return
    if (!(acilisTutar >= 0)) { setHata('Kasa açılışı tutarını kontrol edin.'); return }
    if (acilisTutar === Number(gelen.devir)) { setAcilis(null); return }
    const { error } = await sb.from('kasa_gunu').upsert({ gun, devir: acilisTutar }, { onConflict: 'gun' })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else yenile()
  }

  const masrafEkle = async () => {
    const tutar = Number(m.tutar.replace(/\./g, '').replace(',', '.'))
    if (!m.kalem_id || !(tutar > 0)) return setHata('Kalem ve tutar girin.')
    if (m.odeme === 'plasiyer_odedi' && !m.plasiyer_id) return setHata('Masrafı hangi plasiyer ödedi? Plasiyer seçin.')
    const { error } = await sb.from('masraf').upsert({ istek: istekNo('masraf', [gun, m]), gun, kalem_id: Number(m.kalem_id), aciklama: m.aciklama || null, tutar, odeme: m.odeme, plasiyer_id: m.odeme === 'plasiyer_odedi' ? Number(m.plasiyer_id) : null }, { onConflict: 'istek', ignoreDuplicates: true })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    istekBitti('masraf')
    setHata(''); setM({ ...m, aciklama: '', tutar: '' }); yenile()
  }
  const masrafSil = async (id: number) => {
    if (!confirm('Masraf silinsin mi?')) return
    const { error } = await sb.from('masraf').delete().eq('id', id)
    if (error) setHata(hataMetni(error)); else yenile()
  }
  const kapat = async () => {
    if (!confirm(`Kasa kapatılsın mı? Ertesi güne devir: ${sayi(kasaKalan)} ₺${fark ? ` · Nakit farkı: ${sayi(fark)} ₺` : ''}`)) return
    const { data: u } = await sb.auth.getUser()
    const { error } = await sb.from('kasa_gunu').upsert({ gun, devir: hesap.devir, sayilan: kasaKalan, kupurler: kupur, bankaya_yatan: bankaTutar, kapatan: u.user?.id, kapandi: new Date().toISOString(), degisti: null })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setBankaKayit(banka); kupurSifirla(); bankaSifirla(); yenile() }
  }
  const ac = async () => {
    if (!confirm('Kapanmış kasa tekrar açılsın mı?')) return
    const { error } = await sb.from('kasa_gunu').update({ kapandi: null }).eq('gun', gun)
    if (error) setHata(hataMetni(error)); else yenile()
  }

  if (!acik) return null
  return (
    <div className="kh">
      <section>
        <h3 className="kh-ad">Kasa Hesabı</h3>
        <div className="kh-ic" onKeyDown={enterleIlerle}>
        {acilisVar && !kapali ? <div className="k-hesap" style={{ alignItems: 'center' }}><span>Devir · <b>Kasa açılışı</b><small style={{ display: 'block', color: 'var(--soluk)' }}>Kasadaki parayı bir kere yazın. Günü kapatınca bu kutu kalkar.</small></span>
          <input className="k-kutu" style={{ width: 120, height: 28, textAlign: 'right' }} inputMode="decimal" placeholder="0" value={acilis ?? (Number(gelen.devir) ? sayi(gelen.devir) : '')} onChange={(e) => { setHata(''); setAcilis(e.target.value) }} onBlur={() => void acilisKaydet()} aria-label="Kasa açılışı" /></div>
        : <div className="k-hesap"><span>Devir{hesap.devir_gunu ? ` (${new Date(hesap.devir_gunu).toLocaleDateString('tr-TR')})` : ''}</span><b>{sayi(hesap.devir)}</b></div>}
        <div className="k-hesap" style={{ color: 'var(--yesil-yazi)' }}><span>+ Merkez / Ofis nakit tahsilatı</span><b>{sayi(hesap.dukkan_nakit)}</b></div>
        <div className="k-hesap" style={{ color: 'var(--yesil-yazi)' }}><span>+ Alınan hesaplar (plasiyer, dükkan)</span><b>{sayi(hesap.plasiyer_hesap)}</b></div>
        {aksam.haric.length > 0 && <div className="kh-haric"><b>Hesabı alınmadı, bu akşama dahil değil:</b> {aksam.haric.map((x) => `${x.ad} (${sayi(x.nakit)})`).join(', ')}</div>}
        {Number(hesap.diger_giris) > 0 && <div className="k-hesap" style={{ color: 'var(--yesil-yazi)' }}><span>+ Satış dışı giriş</span><b>{sayi(hesap.diger_giris)}</b></div>}
        <div className="k-hesap" style={{ color: 'var(--kirmizi-yazi)' }}><span>− Kasadan nakit masraf</span><b>{sayi(hesap.nakit_masraf)}</b></div>
        {Number(hesap.diger_cikis) > 0 && <div className="k-hesap" style={{ color: 'var(--kirmizi-yazi)' }}><span>− Satış dışı çıkış</span><b>{sayi(hesap.diger_cikis)}</b></div>}
        <div className="k-hesap" style={{ borderTop: '1px solid var(--cizgi)', paddingTop: 6 }}><span>Bankaya yatması gereken</span><b style={{ fontSize: 16 }}>{sayi(hesap.olmasi_gereken)}</b></div>
        <div className="k-hesap" style={{ color: 'var(--kirmizi-yazi)', alignItems: 'center' }}><span>− Bankaya yatan</span>
          <input className="k-kutu" style={{ width: 120, height: 28, textAlign: 'right' }} inputMode="decimal" disabled={kapali} placeholder="0" value={banka} onChange={(e) => setBanka(e.target.value)} onBlur={bankaKaydet} aria-label="Bankaya yatan" /></div>
        <div className="k-hesap"><span>Ertesi güne devir</span><b style={{ fontSize: 18 }}>{sayi(kapali ? Number(hesap.sayilan) : kalmasiGereken)}</b></div>
        <div className="k-hesap" style={{ fontSize: 12, color: 'var(--soluk)' }}><span>Bilgi: kredi kartı ile giren (bankaya geçer)</span><span>{sayi(kartToplam)}</span></div>
        {avans > 0 && <div className="k-hesap" style={{ fontSize: 12, color: 'var(--soluk)' }}><span>· bunun avansı</span><span>{sayi(avans)}</span></div>}
        <div style={{ fontWeight: 700, marginTop: 6 }}>Günün nakdi · küpür sayımı</div>
        <div className="k-hesap"><span>Nakit kasaya giren (masraf düşülmüş)</span><b>{sayi(nakitGiren)}</b></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: '6px 10px' }}>
          {KUPURLER.map((k) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 50, textAlign: 'right', fontWeight: 700 }}>{k} ₺</span><span>×</span>
              <input className="k-kutu" style={{ width: 64, height: 28, textAlign: 'right' }} type="number" min={0} disabled={kapali} value={kupur[String(k)] ?? ''}
                onChange={(e) => setKupur({ ...kupur, [String(k)]: Math.max(0, parseInt(e.target.value, 10) || 0) })} aria-label={`${k} adedi`} />
            </label>
          ))}
        </div>
        <div className="k-hesap"><span>Sayılan</span><b style={{ fontSize: 18 }}>{sayi(sayilan)}</b></div>
        <div className={`kh-durum ${durumRenk}`}>{durum}</div>
        {!kapali && degisti && <div className="kh-durum acikvar" style={{ fontSize: 14 }}>Kapandıktan sonra rakam değişti ({saat(degisti)}). Kontrol edip günü yeniden kapatın.</div>}
        {kapali ? <button className="k-btn beyaz" onClick={ac}>Kasayı Tekrar Aç</button> : <button className="k-btn yesil" onClick={kapat}>✓ {degisti ? 'Günü Yeniden Kapat' : 'Günü Kapat'}</button>}
        <span style={{ fontSize: 12 }}>Küpürle sadece günün nakdi sayılır. Ertesi güne devir = devir + sayılan nakit − bankaya yatan (pazar atlanır).</span>
        </div>
      </section>
      <section className="kh-masraf" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h3 style={{ color: 'var(--baslik)', fontSize: 16 }}>Masraflar</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, background: '#2C3E50', padding: 8 }} onKeyDown={enterleIlerle}>
          <select className="k-kutu" style={{ flex: '1 1 140px' }} value={m.kalem_id} onChange={(e) => setM({ ...m, kalem_id: e.target.value })} aria-label="Masraf kalemi">
            <option value="">Kalem Seçin</option>{kalemler.map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
          </select>
          <input className="k-kutu" style={{ flex: '2 1 200px' }} placeholder="Açıklama" value={m.aciklama} onChange={(e) => setM({ ...m, aciklama: e.target.value })} />
          <input className="k-kutu" style={{ flex: '1 1 100px', textAlign: 'right' }} placeholder="Tutar" inputMode="decimal" value={m.tutar} onChange={(e) => setM({ ...m, tutar: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && masrafEkle()} />
          <select className="k-kutu" style={{ flex: '1 1 140px' }} value={m.odeme} onChange={(e) => setM({ ...m, odeme: e.target.value })} aria-label="Ödeme">
            <option value="kasadan_nakit">Kasadan Nakit</option><option value="kart">Kart</option><option value="plasiyer_odedi">Plasiyer Ödedi</option>
          </select>
          {m.odeme === 'plasiyer_odedi' && (
            <select className="k-kutu" style={{ flex: '1 1 150px' }} value={m.plasiyer_id} onChange={(e) => setM({ ...m, plasiyer_id: e.target.value })} aria-label="Ödeyen plasiyer">
              <option value="">Hangi plasiyer?</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}
            </select>
          )}
          <button className="k-btn turuncu" onClick={masrafEkle}>Ekle</button>
        </div>
        <div style={{ background: 'var(--kart)' }}>
          <table className="k-tablo sol">
            <thead><tr><th>SAAT</th><th>KALEM</th><th>AÇIKLAMA</th><th>ÖDEME</th><th>TUTAR</th><th></th></tr></thead>
            <tbody>
              {masraflar.map((x) => <tr key={x.id}><td>{saat(x.zaman)}</td><td>{x.kalem?.ad}</td><td>{x.aciklama}</td><td>{odemeAd[x.odeme]}{x.plasiyer ? ` · ${buyuk(x.plasiyer.ad)}` : ''}</td><td>{sayi(x.tutar)}</td>
                <td><button className="k-btn kirmizi" style={{ padding: '2px 8px' }} onClick={() => masrafSil(x.id)} aria-label="Masrafı sil">✕</button></td></tr>)}
              {masraflar.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center' }}>Masraf yok</td></tr>}
            </tbody>
            <tfoot><tr><td colSpan={4}>TOPLAM</td><td>{sayi(masraflar.reduce((x, y) => x + Number(y.tutar), 0))}</td><td></td></tr></tfoot>
          </table>
        </div>
        <KalemOzeti kalemler={kalemler} masraflar={masraflar} />
        {hata && <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>}
        <SatisDisi gun={gun} yenile={yenile} />
        <button className="k-btn yesil" style={{ alignSelf: 'flex-start' }} onClick={() => hesapExcel({ gun, hesap, masraflar: aksam.masraflar, kalemler, personel, poslar, banka: bankaTutar, kupur, sayilan, kartToplam, avans })}>⬇ Excel (Akşam Hesap Düzeni)</button>
      </section>
    </div>
  )
}

type Cari = { id: number; ad: string | null; soyad: string | null }
// cekYok: telefonda çek/senet yalnız tahsilatçıda çıkar, diğer plasiyerlerde gizlenir
export function TahsilatPencere({ kapat, bitti, plasiyer, musteriBaslangic, taslakAd, cekYok }: { taslakAd?: string; cekYok?: boolean; kapat: () => void; bitti: () => void; plasiyer?: number; musteriBaslangic?: { id: number; ad: string | null; soyad: string | null } }) {
  const [q, setQ] = useState('')
  const [sonuc, setSonuc] = useState<{ id: number; ad: string | null; soyad: string | null; telefon: string | null; semt: string | null }[]>([])
  const [musteri, setMusteri] = useState<{ id: number; ad: string | null; soyad: string | null } | null>(null)
  const [bakiye, setBakiye] = useState<number | null>(null)
  const [sinir, setSinir] = useState<number | null>(null) // plasiyer en fazla müşterinin borcu kadar alır
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  // Günlük Kasa'dan açılınca yazılanlar kaydedilene kadar taslak kalır
  const [tas] = useState(() => (taslakAd ? sakliOku<{ f: { tutar: string; yontem: string; pos: string; plasiyer: string; aciklama: string }; musteri: Cari | null }>(taslakAd) : null))
  const [f, setF] = useState(() => { const v = tas?.f ?? { tutar: '', yontem: 'nakit', pos: '', plasiyer: plasiyer ? String(plasiyer) : '', aciklama: '' }; return cekYok && v.yontem === 'cek' ? { ...v, yontem: 'nakit' } : v })
  const dolu = !!(musteri || f.tutar || f.aciklama)
  useEffect(() => { if (!taslakAd) return; if (dolu) sakliYaz(taslakAd, { f, musteri }); else sakliSil(taslakAd) }, [taslakAd, dolu, f, musteri])
  const [hata, setHata] = useState('')
  useEffect(() => {
    sb.from('plasiyer').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setPlasiyerler(data ?? []))
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => { if (data) sonHaliYaz('pos', data); setPoslar(data ?? sonHali('pos') ?? []) })
  }, [])
  useEffect(() => {
    if (musteri || q.trim().length < 2) { setSonuc([]); return }
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data, error }) => {
      // İnternet yoksa tahsilatçının telefonda kalan borçlu listesinden aranır
      const k = aramaMetni(q), saklanan = error ? sonHali<{ musteri_id: number; ad: string; gsm: string | null; semt: string | null }[]>('borclular') ?? [] : []
      setSonuc(data ?? saklanan.filter((x) => x.ad.includes(k) || (/^\d{4}/.test(k) && x.gsm?.includes(k))).slice(0, 20).map((x) => ({ id: x.musteri_id, ad: x.ad, soyad: null, telefon: x.gsm, semt: x.semt })))
      setHata(error ? 'İnternet yok, müşteri aranamadı.' : '')
    }), 300)
    return () => clearTimeout(t)
  }, [q, musteri])
  const sec = async (m: { id: number; ad: string | null; soyad: string | null }) => {
    setMusteri(m); setSonuc([]); setSinir(null)
    // Plasiyerin telefonundan açıldıysa bakiyesi gizlenen müşteride gösterilmez
    const { data } = await sb.rpc(plasiyer ? 'plasiyer_bakiye' : 'musteri_bakiye', { p_musteri: m.id }); setBakiye(data == null ? null : Number(data))
    if (plasiyer) { const r = await sb.rpc('tahsil_siniri', { p_musteri: m.id }); setSinir(r.error || r.data == null ? null : Number(r.data)) }
  }
  useEffect(() => { const m = musteriBaslangic ?? tas?.musteri; if (m) sec(m) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [bekle, setBekle] = useState(false)
  const kaydet = async () => {
    const tutar = Number(f.tutar.replace(/\./g, '').replace(',', '.'))
    if (!musteri) return setHata('Müşteri seçin.')
    if (!(tutar > 0)) return setHata('Tutar girin.')
    if (plasiyer && sinir != null && f.yontem !== 'avans' && Math.round((tutar - Math.max(sinir, 0)) * 100) > 0) return setHata(sinir <= 0 ? 'Bu müşterinin borcu yok, tahsilat alınamaz. Müşteri alacaklı duruma düşemez.' : `Müşterinin borcu ${tl(sinir)}. En fazla bu kadar alınabilir, müşteri alacaklı duruma düşemez.`)
    if (bankali(f.yontem) && !f.pos) return plasiyer ? setHata('Hangi banka olduğunu seçin.') : bankaUyar(() => setHata('Hangi banka olduğunu seçin.'))
    setBekle(true)
    if (plasiyer) { // plasiyerin telefonu: internet yoksa telefonda bekler, aynı tahsilat iki kez yazılmaz
      const r = await gonder('tahsilat', { musteri_id: musteri.id, tutar, ...yontemCoz(f.yontem), pos_id: bankali(f.yontem) ? f.pos : '', plasiyer_id: plasiyer, aciklama: f.aciklama }, `${adSoyad(musteri)} · tahsilat · ${tl(tutar)} ${{ nakit: 'nakit', kart: 'kart', avans: 'avans (kart)', havale: 'banka', cek: 'çek/senet', indirim: 'indirim' }[f.yontem] ?? ''}`)
      setBekle(false)
      if (r.durum === 'hata') return setHata(r.hata)
      if (taslakAd) sakliSil(taslakAd)
      return bitti()
    }
    const no = istekNo('kasa-tahsilat', [musteri.id, f])
    if (!(await benzerSor(musteri.id, bugunIst(), [{ tutar, yontem: yontemCoz(f.yontem).yontem }], no))) { setBekle(false); return }
    const { error } = await sb.from('tahsilat').upsert({ istek: no, musteri_id: musteri.id, tutar, ...yontemCoz(f.yontem), pos_id: bankali(f.yontem) ? Number(f.pos) : null, plasiyer_id: Number(f.plasiyer) || null, aciklama: f.aciklama || (f.yontem === 'avans' ? 'Avans' : 'Cariden tahsilat') }, { onConflict: 'istek', ignoreDuplicates: true })
    setBekle(false)
    if (!error) istekBitti('kasa-tahsilat')
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { if (taslakAd) sakliSil(taslakAd); bitti() }
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Tahsilat ekle">
        <h2 style={{ fontSize: 18 }}>Tahsilat Ekle (Cariden)</h2>
        {!musteri ? (
          <>
            <input className="giris-kutu" autoFocus placeholder="Müşteri: telefon, isim…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="sonuclar" style={{ maxHeight: 240 }}>{sonuc.map((s) => <button key={s.id} className="sonuc" onClick={() => sec(s)}><span><b>{adSoyad(s)}</b> <span className="soluk kucuk">{telefonGoster(s.telefon)} · {s.semt}</span></span></button>)}</div>
          </>
        ) : (
          <div className="uyari turuncu" style={{ display: 'flex', justifyContent: 'space-between' }}><b>{adSoyad(musteri)}</b><span>Bakiye: {bakiye != null ? tl(bakiye) : '—'}{plasiyer && sinir != null && <> · En fazla: {tl(Math.max(0, sinir))}</>}</span><button className="dugme" style={{ padding: '2px 8px' }} onClick={() => setMusteri(null)}>Değiştir</button></div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <label className="alan" style={{ flex: 1 }}>TUTAR<input className="giris-kutu" inputMode="decimal" value={f.tutar} onChange={(e) => setF({ ...f, tutar: e.target.value })} /></label>
          <label className="alan" style={{ flex: 1 }}>ŞEKLİ<select className="giris-kutu" value={f.yontem} onChange={(e) => setF({ ...f, yontem: e.target.value })}>
            <option value="nakit">Nakit</option><option value="kart">Kredi Kartı</option><option value="avans">Avans (Kredi Kartı)</option><option value="havale">Banka</option>{!cekYok && <option value="cek">Çek / Senet</option>}{!plasiyer && <option value="indirim">İndirim</option>}</select></label>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {bankali(f.yontem) && <label className="alan" style={{ flex: 1 }}>Hangi banka?<select className="giris-kutu" {...bankaBos(f.pos)} value={f.pos} onChange={(e) => setF({ ...f, pos: e.target.value })}><option value="">Seçin</option>{poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>}
          {!plasiyer && <label className="alan" style={{ flex: 1 }}>PERSONEL<select className="giris-kutu" value={f.plasiyer} onChange={(e) => setF({ ...f, plasiyer: e.target.value })}><option value="">Merkez / Ofis</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}</select></label>}
        </div>
        <label className="alan">AÇIKLAMA<input className="giris-kutu" value={f.aciklama} onChange={(e) => setF({ ...f, aciklama: e.target.value })} /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>{taslakAd && dolu && <button className="dugme" style={{ marginRight: 'auto' }} onClick={() => { setMusteri(null); setQ(''); setBakiye(null); setF({ tutar: '', yontem: 'nakit', pos: '', plasiyer: plasiyer ? String(plasiyer) : '', aciklama: '' }) }}>Temizle</button>}<button className="dugme" onClick={kapat}>{taslakAd ? 'Kapat' : 'Vazgeç'}</button><button className="dugme ana" disabled={bekle} onClick={kaydet}>Kaydet</button></div>
      </div>
    </div>
  )
}

type HesapDurum = { plasiyer_id: number; plasiyer: string; son_hesap: string | null; son_tutar: number | null; acik_gun: number; ilk_acik_gun: string | null; teslim_etmeli: number; acik_tutar: number }
type HesapGun = { gun: string; nakit: number; masraf: number; teslim: number }
type Teslim = { plasiyer_id: number; kart_fark: number; kasa_gun: string; id: number; zaman: string; tutar: number; kart: Record<string, number> | null; aciklama: string | null; plasiyer: { ad: string } | null }

type Renk = 'gri' | 'sari' | 'kirmizi' | 'yesil'
type Kutu = { renk: Renk; kapali: boolean; yazi: string }
const KUTU_AD: Record<Renk, string> = { gri: 'Sayım ya da hesap bekleniyor', sari: 'Depo sayımını gönderdi', kirmizi: 'Depo ya da nakit tutmuyor', yesil: 'Hesap kapandı, her şey tutuyor' }
const HesapKutu = ({ k }: { k: Kutu }) => <i className={`hk-kutu ${k.renk}`} title={k.yazi || undefined}>{k.kapali ? '✓' : ''}</i>

// Üstteki tablonun hesap sütunlarını besler
type HesapBilgi = { kutu: Record<number, Kutu>; depo: Record<number, DepoBilgi>; durum: Record<number, HesapDurum>; alinan: Record<number, Teslim[]>; kart: Record<number, number>; avans: Record<number, number>; yenile: number }
const BOS_BILGI: HesapBilgi = { kutu: {}, depo: {}, durum: {}, alinan: {}, kart: {}, avans: {}, yenile: 0 }

function HesapHucreleri({ id, b, gun, nakit, ac, topluAc, sil, yenile }: { id: number; b: HesapBilgi; gun: string; nakit: number; ac: (id: number) => void; topluAc: (id: number) => void; sil: (id: number) => void; yenile: () => void }) {
  const d = b.durum[id], l = b.alinan[id] ?? [], kalan = Number(d?.teslim_etmeli ?? 0)
  const hesapli = !!d && (kalan || nakit || d.acik_gun || l.length || b.kart[id] || b.depo[id]?.zaman)
  return <>
    <td className="hk-teslim">
      {l.map((t) => <div key={t.id}><b>{sayi(t.tutar)}</b> <small>{t.kasa_gun !== gun ? `${new Date(t.kasa_gun).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' })} kasasında` : saat(t.zaman)}</small><button className="hk-sil" onClick={() => sil(t.id)} aria-label="Hesap teslimini sil" title="Hesap teslimini sil">✕</button></div>)}
      {l.length > 0 && Math.abs(kalan) >= 0.01 && <div className="hk-kalan">{sayi(Math.abs(kalan))} {kalan > 0 ? 'kaldı' : 'fazla'}</div>}
      {!!d?.acik_gun && d.ilk_acik_gun! < gun && <button className="db-git hk-kalan" title="Açık günlerin hesabını birlikte al" onClick={() => topluAc(id)}>{d.acik_gun} Gün Birikti · <u>{sayi(d.acik_tutar)}</u></button>}
    </td>
    <td className="hk-depo">{b.depo[id]?.bosaltilir ? <MerkezeCek depoId={b.depo[id]!.id} ad={b.depo[id]!.ad} gun={gun} yenile={yenile} /> : b.depo[id] && <button className="db-git" onClick={() => ac(id)}><DepoOzet d={b.depo[id]} /></button>}</td>
    <td className="hk-dugme">{hesapli && <button className={`k-btn ${l.length ? 'beyaz' : 'mavi'}`} onClick={() => ac(id)}>{l.length ? 'Düzelt' : 'Hesap Al'}</button>}</td>
  </>
}

// Hesapları ve sayımları okur, Hesap al penceresini açar; kendi tablosu yoktur
function PlasiyerHesaplari({ gun, yenile, bildir, acId, acToplu, acildi, tetik }: { acToplu: boolean; tetik: number; gun: string; yenile: () => void; bildir: (f: (b: HesapBilgi) => HesapBilgi) => void; acId: number | null; acildi: () => void }) {
  const [liste, setListe] = useState<HesapDurum[]>([])
  const [bugunAlinan, setBugunAlinan] = useState<Teslim[]>([])
  const [secili, setSecili] = useState<HesapDurum | null>(null)
  const [toplu, setToplu] = useState(false)
  const [depo, setDepo] = useState<Record<number, DepoBilgi>>({})
  const [herkes, setHerkes] = useState<{ id: number; ad: string }[]>([])
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const [d, t] = await Promise.all([
      sb.rpc('plasiyer_hesap_durumu', { p_gun: gun }),
      sb.from('hesap_teslim').select('id, zaman, kasa_gun, tutar, kart, kart_fark, aciklama, plasiyer_id, plasiyer:plasiyer_id(ad)').eq('gun', gun).order('zaman'),
    ])
    const e = d.error ?? t.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const avanslar = await gunAvansi(gun)
    setListe((d.data ?? []) as HesapDurum[]); setBugunAlinan((t.data ?? []) as unknown as Teslim[])
    const [gk, dk, dg, pl, kp] = await Promise.all([
      sb.rpc('gunluk_kasa', { p_gun: gun }),
      sb.rpc('depo_kontrol', { p_gun: gun }),
      sb.from('depo_sayim_gonderim').select('depo_id, zaman, islem_notu').eq('gun', gun),
      sb.from('plasiyer').select('id, ad, depo:kendi_depo(id, ad, aksam_bosaltilir)').eq('aktif', true).order('id'),
      sb.from('hesap_teslim').select('plasiyer_id').eq('gun', gun),
    ])
    const pd = (pl.data ?? []) as unknown as { id: number; ad: string; depo: { id: number; ad: string; aksam_bosaltilir: boolean }[] }[]
    if (dk.error ?? dg.error ?? pl.error ?? kp.error) hataKaydet(dk.error ?? dg.error ?? pl.error ?? kp.error)
    else {
      const hepsi: Record<number, DepoBilgi> = Object.fromEntries(pd.flatMap((p) => {
      const x = p.depo?.[0]; if (!x || (x.id === MERKEZ_DEPO && p.ad !== DUKKAN)) return []
      const g = (dg.data ?? []).find((y) => y.depo_id === x.id)
      return [[p.id, { id: x.id, ad: x.ad, zaman: g?.zaman ?? null, notu: g?.islem_notu ?? null, kisi: pd.filter((y) => y.depo?.[0]?.id === x.id).map((y) => y.ad).join(', '), ortak: pd.filter((y) => y.depo?.[0]?.id === x.id).length > 1, bosaltilir: !!x.aksam_bosaltilir, satirlar: ((dk.data ?? []) as Kontrol[]).filter((y) => y.depo_id === x.id) }]]
      }))
      // Merkez'in sayımı isteğe bağlıdır: girilmediyse tabloda "Göndermedi" yazmaz, dükkanın kutusunu bekletmez
      const db = Object.fromEntries(Object.entries(hepsi).filter(([, x]) => x.id !== MERKEZ_DEPO || x.zaman)) as Record<number, DepoBilgi>
      setDepo(hepsi); setHerkes(pd)
      const verir = new Set(((d.data ?? []) as HesapDurum[]).map((x) => x.plasiyer_id))
      const kt: Record<number, Kutu> = Object.fromEntries(pd.filter((p) => db[p.id] || verir.has(p.id)).map((p) => {
        const kapanis = (kp.data ?? []).find((x) => x.plasiyer_id === p.id), kalan = Number(((d.data ?? []) as HesapDurum[]).find((x) => x.plasiyer_id === p.id)?.teslim_etmeli ?? 0)
        const bos = !!db[p.id]?.bosaltilir, b = bos ? undefined : db[p.id], s = b?.zaman ? kontrolSonucu(b.satirlar) : null, depoFark = !!s && (s.dolu.length > 0 || s.toplam.length > 0), nakitFark = !!kapanis && Math.abs(kalan) >= 0.01
        const kapali = !!kapanis, sayildi = bos ? kapali : !!b?.zaman
        const renk: Renk = depoFark || nakitFark ? 'kirmizi' : (kapali || !verir.has(p.id)) && (sayildi || (!b && kapali)) ? 'yesil' : sayildi ? 'sari' : 'gri'
        const yazi = [!b ? '' : !sayildi ? 'Depo sayımı gelmedi' : depoFark ? `Depo tutmuyor: ${[...s!.dolu, ...s!.toplam.map((x) => `toplam ${x}`)].join(', ')}` : s ? 'Depo tutuyor' : 'Depo sayımı geldi (ilk sayım)',
          !verir.has(p.id) ? '' : !kapali ? 'Hesap kapatılmadı' : nakitFark ? `Hesap kapatıldı, nakit farkı ${sayi(-kalan)} TL` : 'Hesap kapatıldı'].filter(Boolean).join(' · ')
        return [p.id, { renk, kapali, yazi }]
      }))
      const sistem = ((gk.data ?? []) as Satir[]).map((x) => [x.plasiyer_id, Object.values(x.pos ?? {}).reduce((a, b) => a + Number(b), 0)] as const)
      const alinan: Record<number, Teslim[]> = {}
      for (const x of (t.data ?? []) as unknown as Teslim[]) (alinan[x.plasiyer_id] ??= []).push(x)
      bildir((b) => ({ ...b, kutu: kt, depo: db, durum: Object.fromEntries(((d.data ?? []) as HesapDurum[]).map((x) => [x.plasiyer_id, x])), alinan, kart: Object.fromEntries(sistem),
        avans: Object.fromEntries(pd.map((p) => [p.id, avansTopla(avanslar.filter((a) => a.plasiyer_id === p.id))])) }))
    }
  }, [gun, bildir])
  // Akşam sayımlar geldikçe kutular kendiliğinden renklensin
  useEffect(() => { yukle(); const t = setInterval(() => { if (!document.hidden) void yukle() }, 120000); return () => clearInterval(t) }, [yukle, tetik])
  useEffect(() => {
    if (acId == null) return
    const ad = herkes.find((x) => x.id === acId)?.ad ?? ''
    setSecili(liste.find((x) => x.plasiyer_id === acId) ?? { plasiyer_id: acId, plasiyer: ad, son_hesap: null, son_tutar: null, acik_gun: 0, ilk_acik_gun: null, teslim_etmeli: 0, acik_tutar: 0 })
    setToplu(acToplu)
    acildi()
  }, [acId, acToplu, liste, herkes, acildi])
  // Pencere yeniden kurulunca rakamlar baştan okunur; yazılan tutarlar taslakta kalır
  const [tazelik, setTazelik] = useState<{ n: number; mesaj?: string }>({ n: 0 })
  const bitti = () => { setSecili(null); setTazelik((t) => ({ n: t.n + 1 })); yukle(); yenile() }
  if (!hata && !secili) return null
  return (
    <>
      {hata && <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>}
      {secili && <HesapAlPencere key={`${secili.plasiyer_id}-${tazelik.n}`} bilgi={tazelik.mesaj} tazele={(mesaj) => { yukle(); setTazelik((t) => ({ n: t.n + 1, mesaj })) }} toplu={toplu} eski={[...bugunAlinan].reverse().find((t) => t.plasiyer_id === secili.plasiyer_id)} gun={gun} d={secili} depo={depo[secili.plasiyer_id]} sadeceDepo={!liste.some((x) => x.plasiyer_id === secili.plasiyer_id)} yenile={yukle} kapat={() => { setSecili(null); setTazelik((t) => ({ n: t.n + 1 })) }} bitti={bitti} />}
    </>
  )
}

type DepoBilgi = { id: number; ad: string; zaman: string | null; notu: string | null; kisi: string; ortak: boolean; bosaltilir: boolean; satirlar: Kontrol[] }
function DepoOzet({ d }: { d?: DepoBilgi }) {
  if (!d) return <>—</>
  if (!d.zaman) return <span style={{ color: 'var(--turuncu)' }}>Göndermedi</span>
  const s = kontrolSonucu(d.satirlar)
  if (!s) return <>Gönderdi {saat(d.zaman)} · ilk sayım</>
  if (!s.dolu.length && !s.toplam.length) return <b style={{ color: 'var(--yesil-yazi)' }}>✓ Tutuyor</b>
  return <span style={{ color: 'var(--kirmizi)', fontWeight: 700, fontSize: 12 }}>{s.dolu.length > 0 && <>Dolu: {s.dolu.join(', ')}<br /></>}{s.toplam.length > 0 && <>Dolu + boş: {s.toplam.join(', ')}</>}</span>
}

// Akşam boşaltılan depo (örn. Çarşı): kalan ürünleri önce gösterir, onaylanınca Merkez'e transfer eder
type CekSatir = { urun: string; durum: string; miktar: number }
function MerkezeCek({ depoId, ad, gun, yenile }: { depoId: number; ad: string; gun: string; yenile: () => void }) {
  const [liste, setListe] = useState<CekSatir[] | null>(null)
  const [bekle, setBekle] = useState(false)
  const [mesaj, setMesaj] = useState<{ hata: boolean; m: string } | null>(null)
  const bugunMu = gun === bugun()
  const ac = async () => {
    setBekle(true); setMesaj(null)
    const { data, error } = await sb.rpc('depo_bosalt', { p_depo: depoId, p_uygula: false })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj({ hata: true, m: hataMetni(error) }); return }
    if (!data?.length) { setMesaj({ hata: false, m: `${ad} deposunda çekilecek ürün yok.` }); return }
    setListe(data as CekSatir[])
  }
  const uygula = async () => {
    setBekle(true)
    const { error } = await sb.rpc('depo_bosalt', { p_depo: depoId, p_uygula: true })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj({ hata: true, m: hataMetni(error) }); return }
    setListe(null); setMesaj({ hata: false, m: `✓ ${ad} deposu Merkez'e boşaltıldı.` }); yenile()
  }
  return (
    <div className="mc">
      {bugunMu ? <button className="k-btn turuncu" disabled={bekle} onClick={ac}>Ürünleri Merkeze Çek</button> : <span className="soluk">Akşam Merkez'e boşaltılır</span>}
      {mesaj && <div className={mesaj.hata ? 'mc-hata' : 'mc-tamam'} role="status">{mesaj.m}</div>}
      {liste && (
        <div className="pencere-arka" onClick={() => !bekle && setListe(null)}>
          <div className="pencere" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Merkeze çek">
            <h2 style={{ fontSize: 18, margin: '0 0 4px' }}>{ad} → Merkez</h2>
            <p className="soluk" style={{ margin: '0 0 10px' }}>Depo fişi oluşturulacak. Bu ürünler Merkez'e aktarılsın mı?</p>
            <table className="k-tablo sol"><thead><tr><th>ÜRÜN</th><th>DURUM</th><th style={{ textAlign: 'right' }}>ADET</th></tr></thead>
              <tbody>{liste.map((x, i) => <tr key={i}><td>{x.urun}</td><td>{x.durum === 'bos' ? 'Boş' : 'Dolu'}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{x.miktar}</td></tr>)}</tbody></table>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button className="k-btn beyaz" disabled={bekle} onClick={() => setListe(null)}>Vazgeç</button>
              <button className="k-btn yesil" disabled={bekle} onClick={() => void uygula()}>{bekle ? 'Aktarılıyor…' : 'Onayla ve Transfer Et'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

type PosKart = { id: number; ad: string; sistem: number }
// eski: bu gün alınmış hesap varsa yenisi eklenmez, o düzeltilir
// toplu: uyarıdan açıldı, yalnız açık günler; önceki açık günü olan ve bu günü alınmamış hesapta da günler birlikte gelir
function HesapAlPencere({ toplu, eski, gun, d, depo, sadeceDepo, yenile, kapat, bitti, bilgi, tazele }: { bilgi?: string; tazele: (mesaj: string) => void; toplu: boolean; eski?: Teslim; gun: string; d: HesapDurum; depo?: DepoBilgi; sadeceDepo: boolean; yenile: () => void; kapat: () => void; bitti: () => void }) {
  const birlikte = !sadeceDepo && !!d.ilk_acik_gun && d.ilk_acik_gun < gun && (toplu || !eski)
  const [gunler, setGunler] = useState<(HesapGun & { kart: number })[] | null>(null)
  const [cari, setCari] = useState<{ tutar: number; teslimde: number } | null>(null) // bu günün cari tahsilatı (rakamların içinde)
  const [kartlar, setKartlar] = useState<PosKart[]>([])
  const [avanslar, setAvanslar] = useState<Avans[]>([])
  const avansYaz = (n: number) => n > 0 && <small className="avans">avans {sayi(n)} TL</small>
  const [kartAlindi, setKartAlindi] = useState(false) // aynı gün ikinci hesapta kart yeniden sorulmaz
  const [fis, setFis] = useState<Record<number, string>>({})
  // Yazılıp gönderilmeyen adet ve tutarlar pencere kapansa da kalır
  const hesapAd = hesapTaslagi(d.plasiyer_id, gun)
  const [taslak] = useState(() => { eskiTaslaklariAt(); return sakliOku<{ tutar: string; aciklama: string; fis: Record<number, string> | null }>(hesapAd) })
  const [say, setSay] = useState(() => !!depo && !!sakliOku(sayimTaslagi(depo.id, gun)))
  const [taslakVar, setTaslakVar] = useState(!!taslak)
  const [standart, setStandart] = useState<OkluUrun[]>([])
  useEffect(() => { sb.from('urun').select('id, ad, bos_doner').eq('aktif', true).order('id').then(({ data }) => setStandart((data ?? []).filter((u) => (u.bos_doner ? !SECMELI.test(u.ad) : HER_AKSAM.test(u.ad))).map((u) => ({ id: u.id, ad: u.ad, tup: u.bos_doner })))) }, [])
  const [tutar, setTutar] = useState(taslak?.tutar ?? (eski ? String(Number(eski.tutar)).replace('.', ',') : ''))
  const [aciklama, setAciklama] = useState(taslak?.aciklama ?? eski?.aciklama ?? '')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  // Üstünde teslim edilmemiş sipariş varken hesap kapatılmaz (veritabanı da engeller); hesabı düzeltmek serbest.
  // Siparişler onaylandıktan sonra ilk basışta hesap kapanmaz: rakamlar yenilenir, kontrol edilip yeniden basılır.
  const [bekleyen, setBekleyen] = useState<number[] | null>(null)
  const [beklendi, setBeklendi] = useState(false)
  const bekleyenGetir = useCallback(async () => {
    const son = new Date(new Date(`${gun}T00:00:00+03:00`).getTime() + 864e5).toISOString()
    const { data, error } = await sb.from('siparis').select('fis_no').eq('plasiyer_id', d.plasiyer_id).eq('durum', 'yeni').lt('olusturuldu', son).or(`ileri_tarih.is.null,ileri_tarih.lt.${son}`).order('fis_no')
    if (error) { hataKaydet(error); return null }
    const l = (data ?? []).map((x) => x.fis_no as number)
    setBekleyen(l); if (l.length) setBeklendi(true)
    return l
  }, [d.plasiyer_id, gun])
  useEffect(() => { if (!eski && !sadeceDepo) void bekleyenGetir() }, [bekleyenGetir, eski, sadeceDepo])
  // true: hesap kapatılabilir
  const siparisKontrol = async () => {
    if (eski) return true
    const l = await bekleyenGetir()
    if (l == null) { setHata('Bekleyen siparişler kontrol edilemedi. Yeniden deneyin.'); return false }
    if (l.length) { setHata('Plasiyerde teslim edilmemiş sipariş var, lütfen siparişleri onaylayınız.'); return false }
    if (beklendi) { tazele('Siparişler onaylandı, rakamlar güncellendi. Şimdi kontrol edip tekrar hesabı kapatınız.'); return false }
    return true
  }
  useEffect(() => {
    let iptal = false
    ;(async () => {
      const [n, h, ps] = await Promise.all([
        sb.rpc('plasiyer_nakit_gunleri', { p_plasiyer: d.plasiyer_id, p_bitis: gun }),
        sb.from('hesap_teslim').select('id, gun, kart').eq('plasiyer_id', d.plasiyer_id).eq('gun', gun),
        sb.from('pos').select('id, ad, aktif').order('id'),
      ])
      const e = n.error ?? h.error ?? ps.error
      if (e) { hataKaydet(e); if (!iptal) setHata(hataMetni(e)); return }
      const bas = gun, tarihler = [gun] // hesap günlük alınır
      const [kasalar, gs] = await Promise.all([
        Promise.all(tarihler.map((g) => sb.rpc('gunluk_kasa', { p_gun: g }))),
        sb.from('plasiyer_gun_sonu').select('gun, pos').eq('plasiyer_id', d.plasiyer_id).gte('gun', bas).lte('gun', gun),
      ])
      const e2 = kasalar.find((x) => x.error)?.error ?? gs.error
      if (e2) { hataKaydet(e2); if (!iptal) setHata(hataMetni(e2)); return }
      if (iptal) return
      const pos = kasalar.map((x) => ((x.data ?? []) as Satir[]).find((y) => y.plasiyer_id === d.plasiyer_id)?.pos ?? {})
      const ks = ((kasalar[0]?.data ?? []) as Satir[]).find((y) => y.plasiyer_id === d.plasiyer_id)
      setCari(ks ? { tutar: Number(ks.cariden_tahsil), teslimde: Number(ks.fazla ?? 0) } : null)
      const nakit = (n.data ?? []) as HesapGun[]
      setGunler([...new Set([...tarihler, ...nakit.filter((x) => x.gun === gun).map((x) => x.gun)])].sort().map((g) => {
        const x = nakit.find((y) => y.gun === g), k = pos[tarihler.indexOf(g)] ?? {}
        return { gun: g, nakit: Number(x?.nakit ?? 0), masraf: Number(x?.masraf ?? 0), teslim: Number(x?.teslim ?? 0) - (g === gun ? Number(eski?.tutar ?? 0) : 0), kart: Object.values(k).reduce((a, b) => a + Number(b), 0) }
      }).filter((x) => x.nakit || x.masraf || x.teslim || x.kart || x.gun === gun))
      const yazilan: Record<number, number> = {}
      for (const x of gs.data ?? []) for (const [id, v] of Object.entries((x.pos ?? {}) as Record<string, number>)) yazilan[Number(id)] = (yazilan[Number(id)] ?? 0) + Number(v)
      setKartlar((ps.data ?? []).map((p) => ({ id: p.id, ad: p.ad, sistem: pos.reduce((t, x) => t + Number(x[p.ad] ?? 0), 0), aktif: p.aktif })).filter((p) => p.aktif || p.sistem))
      setFis(taslak?.fis ?? Object.fromEntries(Object.entries(eski?.kart ?? yazilan).map(([id, v]) => [id, String(v).replace('.', ',')])))
      setKartAlindi((h.data ?? []).some((x) => x.gun === gun && x.kart && x.id !== eski?.id))
    })()
    return () => { iptal = true }
  }, [d, gun, taslak]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let iptal = false; gunAvansi(gun, d.plasiyer_id).then((l) => { if (!iptal) setAvanslar(l) }); return () => { iptal = true } }, [gun, d])
  const taslakYaz = (a: { tutar?: string; aciklama?: string; fis?: Record<number, string> }) => { setTaslakVar(true); sakliYaz(hesapAd, { tutar, aciklama, fis: gunler ? fis : null, ...a }) }
  const oku = paraTopla
  const depoGor = !!depo && (!(toplu && birlikte) || depo.id === MERKEZ_DEPO)
  const toplamli = (s: string) => /\d\s*[+-]/.test(s)
  const girilen = oku(tutar) ?? NaN
  // Kart fişleri sistemden azsa o tutar nakit alınmış demektir: nakit o kadar fazla gelmeli
  // Toplam kart karşılaştırılır: en az biri yazıldıysa boş kalanlar 0 sayılır, hiçbiri yazılmadıysa kart kontrol edilmez
  const yazili = kartAlindi ? [] : kartlar.flatMap((p) => { const v = oku(fis[p.id] ?? ''); return v == null ? [] : [{ ...p, v }] })
  const kartSistem = kartlar.reduce((t, p) => t + p.sistem, 0), kartYazilan = yazili.reduce((t, p) => t + p.v, 0)
  const posFark = yazili.length ? Math.round((kartYazilan - kartSistem) * 100) / 100 : null
  const olmasi = Number(d.teslim_etmeli) + Number(eski?.tutar ?? 0) + Number(eski?.kart_fark ?? 0) - (posFark || 0)
  const fark = girilen - olmasi
  const kaydet = async () => {
    if (!tutar.trim() || !(girilen >= 0)) return setHata('Saydığınız nakdi yazın; nakit yoksa 0 yazın.')
    if (yazili.some((p) => !(p.v >= 0))) return setHata('Kart tutarlarını kontrol edin.')
    setBekle(true)
    if (!(await siparisKontrol())) { setBekle(false); return }
    const kayit = { tutar: girilen, nakit_fark: Math.round(fark * 100) / 100, aciklama: aciklama || null, ...(yazili.length ? { kart: Object.fromEntries(yazili.map((p) => [p.id, p.v])), kart_fark: posFark } : { kart: null, kart_fark: 0 }) }
    const { error } = eski ? await sb.from('hesap_teslim').update(kayit).eq('id', eski.id) : await sb.from('hesap_teslim').insert({ plasiyer_id: d.plasiyer_id, gun, ...kayit })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { sakliSil(hesapAd); bitti() }
  }
  const farkH = (f: number | null) => <b style={{ color: f == null ? '#94A3B8' : Math.abs(f) < 0.01 ? 'var(--yesil-yazi)' : f < 0 ? 'var(--kirmizi)' : 'var(--turuncu)' }}>{f == null || Number.isNaN(f) ? '—' : `${sayi(f)} TL`}</b>
  const kutu = (v: string, yaz: (s: string) => void, ad: string, odak = false) => (
    <><input className="giris-kutu" inputMode="tel" autoFocus={odak} aria-label={ad} value={v} onChange={(e) => { setHata(''); yaz(e.target.value) }} />
      {toplamli(v) && <div className="hk-toplam">{Number.isNaN(oku(v)) ? 'Kontrol edin' : `= ${sayi(oku(v))}`}</div>}</>
  )
  return (
    <div className="pencere-arka">
      <div className="pencere hesap-al" role="dialog" aria-label="Hesap al">
        <div className="ho-ust">
          <div><h2>{d.plasiyer.toLocaleUpperCase('tr-TR')}</h2><span>{eski && !birlikte ? `${saat(eski.zaman)}’de alınan hesap düzeltiliyor · ` : ''}{depo ? `${depo.ad} · ` : ''}{new Date(gun).toLocaleDateString('tr-TR')}</span></div>
          {depo && depoGor && gun >= bugunIst(6) && gun <= bugunIst() && <button onClick={() => setSay((s) => !s)}>{say ? 'Tabloya Dön' : depo.zaman ? 'Sayımı Düzenle' : 'Sayımı Gir'}</button>}
          <button onClick={yenile}>Yenile</button><button onClick={kapat} aria-label="Kapat">✕</button>
        </div>

        {depo && depoGor && <>
          <h3>Depo Stoğu</h3>
          {say ? <DepoRapor depo={depo} kisi={depo.kisi} plasiyer={d.plasiyer_id} gun={gun} gonderildi={() => { setSay(false); yenile() }}
            beklenen={depo.satirlar.filter((x) => x.devir_gun).map((x) => ({ urun_id: x.urun_id, beklenen_dolu: x.olmali_dolu!, beklenen_bos: x.olmali_bos! }))} />
            : <DepoOklu beklenmez={depo.id === MERKEZ_DEPO} satirlar={depo.satirlar} standart={standart} geldi={!!depo.zaman} gun={gun} kisi={depo.ortak ? depo.ad : d.plasiyer.toLocaleUpperCase('tr-TR')} />}
          {depo.notu && <p className="ho-bilgi"><b>Sayım notu:</b> {depo.notu}</p>}
          {depo.ortak && <p className="ho-bilgi">Bu depoyu {depo.kisi} birlikte kullanıyor; fark deponun tamamına ait.</p>}
        </>}

        {!sadeceDepo && !eski && !!bekleyen?.length && <div className="uyari kirmizi" role="alert"><b>Plasiyerde teslim edilmemiş sipariş var, lütfen siparişleri onaylayınız.</b> {d.plasiyer.toLocaleUpperCase('tr-TR')} · {bekleyen.length} sipariş (fiş {bekleyen.slice(0, 10).join(', ')}{bekleyen.length > 10 ? '…' : ''})</div>}
        {!sadeceDepo && <MasrafOnayKutusu plasiyer={d.plasiyer_id} degisti={tazele} />}
        {!sadeceDepo && bilgi && !bekleyen?.length && <div className="uyari turuncu" role="status"><b>{bilgi}</b></div>}
        {sadeceDepo ? <p className="ho-bilgi">Bu hesaptan ayrıca nakit alınmaz; satışları doğrudan kasaya girer.</p> : birlikte ? <TopluHesap plasiyer={d.plasiyer_id} gun={gun} gunAlindi={!!eski} kapat={kapat} bitti={bitti} kontrol={siparisKontrol} /> : <>
        {gunler && gunler.length > 1 && (
          <table className="ho-odeme gunler">
            <thead><tr><th>Gün</th><th>Nakit</th><th>Masraf</th><th>Teslim</th><th>Kredi kartı</th></tr></thead>
            <tbody>{gunler.map((x) => <tr key={x.gun}><td>{new Date(x.gun).toLocaleDateString('tr-TR')}</td><td>{sayi(x.nakit)}</td><td>{x.masraf ? `−${sayi(x.masraf)}` : ''}</td><td>{x.teslim ? `−${sayi(x.teslim)}` : ''}</td><td>{x.kart ? sayi(x.kart) : ''}</td></tr>)}</tbody>
          </table>
        )}
        <table className="ho-odeme" onKeyDown={enterleIlerle}>
          <thead><tr><th>Ödeme</th><th>Sistem</th><th>Sizin girdiğiniz</th><th>Fark</th><th>Uyarı</th></tr></thead>
          <tbody>
            <tr><td>Nakit</td><td><b>{sayi(olmasi)} TL</b></td><td>{kutu(tutar, (s) => { setTutar(s); taslakYaz({ tutar: s }) }, 'Alınan nakit', true)}</td><td>{farkH(tutar.trim() ? fark : null)}</td>
              <td>{!tutar.trim() ? 'Saydığınız nakdi yazın.' : Number.isNaN(fark) ? '' : Math.abs(fark) < 0.01 ? <span className="iyi">Tutarlar eşleşiyor.</span> : fark < 0 ? 'Eksik. Bu günün farkı olarak kalır, sonraki güne geçmez.' : 'Fazla. Bu günün farkı olarak kalır, sonraki güne geçmez.'}</td></tr>
            {kartAlindi ? <tr><td>Kredi kartı</td><td colSpan={4}>Bu günün kartı önceki hesapta alındı.</td></tr> : <>
              {kartlar.map((p) => { const v = oku(fis[p.id] ?? ''); return (
                <tr key={p.id}><td>{p.ad}</td><td>{p.sistem ? `${sayi(p.sistem)} TL` : '—'}{avansYaz(avansTopla(avanslar.filter((a) => a.pos_id === p.id)))}</td><td>{kutu(fis[p.id] ?? '', (s) => { const y = { ...fis, [p.id]: s }; setFis(y); taslakYaz({ fis: y }) }, `${p.ad} POS fişi`)}</td>
                  <td>{farkH(v == null && !(yazili.length && p.sistem) ? null : (v ?? 0) - p.sistem)}</td><td>{v == null ? (yazili.length ? 'Boş · 0 sayıldı.' : '') : 'Toplama dahil edilir.'}</td></tr>
              ) })}
              <tr className="ho-top"><td>Toplam kredi kartı</td><td>{sayi(kartSistem)} TL{avansYaz(avansTopla(avanslar))}</td><td>{yazili.length ? `${sayi(kartYazilan)} TL` : '—'}</td><td>{farkH(posFark)}</td>
                <td>{posFark == null ? (kartSistem ? 'Kart tutarı yazılmadı, kontrol edilmiyor.' : '') : Number.isNaN(posFark) ? '' : Math.abs(posFark) < 0.01 ? <span className="iyi">Tutarlar eşleşiyor.</span> : posFark < 0 ? `Kart az: ${sayi(-posFark)} TL nakit alınmış sayıldı, olması gereken nakde eklendi.` : `Kart fazla: ${sayi(posFark)} TL olması gereken nakitten düşüldü.`}</td></tr>
            </>}
          </tbody>
        </table>
        {cari && cari.tutar > 0 && <p className="ho-bilgi"><b>Cari tahsilat: {sayi(cari.tutar)} TL</b> (müşterilerin eski borcundan alınan{cari.teslimde > 0 ? `, ${sayi(cari.teslimde)} TL'si teslimde sipariş tutarından fazla alınan` : ''}). Yukarıdaki nakit ve kart rakamlarının içindedir.</p>}
        <input className="giris-kutu" value={aciklama} onChange={(e) => { setAciklama(e.target.value); taslakYaz({ aciklama: e.target.value }) }} placeholder="Not (isteğe bağlı)" aria-label="Not" />
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div className="ho-alt"><button className="ho-kapat" disabled={bekle || !gunler || !tutar.trim()} onClick={kaydet}>{eski ? 'Hesabı Düzelt' : 'Hesabı Kapat'}</button><button className="dugme" onClick={kapat}>Kapat</button>{taslakVar && <span className="ho-bilgi" style={{ alignSelf: 'center' }}>Yazdığınız tutarlar taslak olarak saklanıyor.</span>}</div>
        </>}
      </div>
    </div>
  )
}

type Diger = { id: number; zaman: string; yon: 'giris' | 'cikis'; tutar: number; aciklama: string }
function SatisDisi({ gun, yenile }: { gun: string; yenile: () => void }) {
  const [liste, setListe] = useState<Diger[]>([])
  const [f, setF] = useTaslak(`satisdisi:${gun}`, { yon: 'giris', aciklama: '', tutar: '' })
  const [hata, setHata] = useState('')
  const yukle = useCallback(() => { sb.from('kasa_diger').select('id, zaman, yon, tutar, aciklama').eq('gun', gun).order('zaman').then(({ data }) => setListe((data ?? []) as Diger[])) }, [gun])
  useEffect(() => { yukle() }, [yukle])
  const ekle = async () => {
    const tutar = Number(f.tutar.replace(/\./g, '').replace(',', '.'))
    if (!f.aciklama.trim()) return setHata('Açıklama yazın: kimden geldi, nereye gitti?')
    if (!(tutar > 0)) return setHata('Tutar girin.')
    const { error } = await sb.from('kasa_diger').upsert({ istek: istekNo('kasa-diger', [gun, f]), gun, yon: f.yon, tutar, aciklama: f.aciklama.trim() }, { onConflict: 'istek', ignoreDuplicates: true })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    istekBitti('kasa-diger')
    setHata(''); setF({ ...f, aciklama: '', tutar: '' }); yukle(); yenile()
  }
  const sil = async (id: number) => {
    if (!confirm('Kayıt silinsin mi?')) return
    const { error } = await sb.from('kasa_diger').delete().eq('id', id)
    if (error) setHata(hataMetni(error)); else { yukle(); yenile() }
  }
  return (
    <>
      <h3 style={{ color: 'var(--baslik)', fontSize: 16, marginTop: 8 }}>Satış Dışı Nakit Giriş / Çıkış</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, background: '#2C3E50', padding: 8 }}>
        <select className="k-kutu" style={{ flex: '1 1 120px' }} value={f.yon} onChange={(e) => setF({ ...f, yon: e.target.value })} aria-label="Yön">
          <option value="giris">Kasaya Giren</option><option value="cikis">Kasadan Çıkan</option>
        </select>
        <input className="k-kutu" style={{ flex: '3 1 220px' }} placeholder="Açıklama (zorunlu)" value={f.aciklama} onChange={(e) => setF({ ...f, aciklama: e.target.value })} />
        <input className="k-kutu" style={{ flex: '1 1 100px', textAlign: 'right' }} placeholder="Tutar" inputMode="decimal" value={f.tutar} onChange={(e) => setF({ ...f, tutar: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && ekle()} />
        <button className="k-btn turuncu" onClick={ekle}>Ekle</button>
      </div>
      <div style={{ background: 'var(--kart)' }}>
        <table className="k-tablo sol">
          <thead><tr><th>SAAT</th><th>YÖN</th><th>AÇIKLAMA</th><th>TUTAR</th><th></th></tr></thead>
          <tbody>
            {liste.map((x) => <tr key={x.id}><td>{saat(x.zaman)}</td><td style={{ color: x.yon === 'giris' ? 'var(--yesil-yazi)' : 'var(--kirmizi-yazi)', fontWeight: 700 }}>{x.yon === 'giris' ? 'Giren' : 'Çıkan'}</td><td>{x.aciklama}</td><td>{x.yon === 'cikis' ? '−' : ''}{sayi(x.tutar)}</td>
              <td><button className="k-btn kirmizi" style={{ padding: '2px 8px' }} onClick={() => sil(x.id)} aria-label="Kaydı sil">✕</button></td></tr>)}
            {liste.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center' }}>Kayıt yok</td></tr>}
          </tbody>
        </table>
      </div>
      {hata && <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>}
    </>
  )
}

function KalemOzeti({ kalemler, masraflar }: { kalemler: { id: number; ad: string }[]; masraflar: Masraf[] }) {
  const toplam = (ad: string) => masraflar.filter((m) => m.kalem?.ad === ad).reduce((x, m) => x + Number(m.tutar), 0)
  const adlar = Array.from(new Set([...kalemler.map((k) => k.ad), ...masraflar.map((m) => m.kalem?.ad ?? '')])).filter(Boolean)
  return (
    <div style={{ background: 'var(--kart)', padding: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '2px 18px', fontSize: 13, color: 'var(--baslik)' }}>
      {adlar.map((ad) => { const t = toplam(ad); return <div key={ad} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dotted var(--cizgi)', opacity: t ? 1 : 0.55 }}><span>{ad}</span><b>{t ? sayi(t) : '–'}</b></div> })}
    </div>
  )
}

async function hesapExcel(a: { gun: string; hesap: KasaHesap; masraflar: Masraf[]; kalemler: { id: number; ad: string }[]; personel: Satir[]; poslar: string[]; banka: number; kupur: Record<string, number>; sayilan: number; kartToplam: number; avans: number }) {
  const XLSX = await import('xlsx-js-style')
  const kalin = { font: { bold: true } }
  const para = (v: number) => ({ v, t: 'n', s: { numFmt: '#,##0.00' } })
  const grid: unknown[][] = []
  const yaz = (r: number, c: number, v: unknown) => { while (grid.length <= r) grid.push([]); grid[r][c] = v }
  const tarihStr = new Date(a.gun).toLocaleDateString('tr-TR')
  yaz(0, 7, { v: tarihStr, s: { font: { bold: true, sz: 13 } } })
  ;['PERSONEL ADI', 'NAKİT', 'K.KART'].forEach((t, i) => yaz(1, i, { v: t, s: kalin }))
  yaz(1, 4, { v: 'MASRAFLAR', s: kalin }); yaz(1, 7, { v: 'KASA ÖZETİ', s: kalin })
  let r = 2
  let nakitTop = 0, kartTop = 0
  for (const p of a.personel) {
    const kart = a.poslar.reduce((y, ad) => y + Number(p.pos?.[ad] ?? 0), 0) + Number(p.banka ?? 0)
    nakitTop += Number(p.nakit); kartTop += kart
    yaz(r, 0, p.personel.toLocaleUpperCase('tr-TR')); yaz(r, 1, para(Number(p.nakit))); yaz(r, 2, para(kart)); r++
  }
  yaz(r + 1, 0, { v: 'TOPLAMLAR', s: kalin }); yaz(r + 1, 1, para(nakitTop)); yaz(r + 1, 2, para(kartTop))
  // masraflar kalem kalem
  const adlar = Array.from(new Set([...a.kalemler.map((k) => k.ad), ...a.masraflar.map((m) => m.kalem?.ad ?? '')])).filter(Boolean)
  let m = 2; let mTop = 0
  for (const ad of adlar) {
    const t = a.masraflar.filter((x) => x.kalem?.ad === ad).reduce((x, y) => x + Number(y.tutar), 0)
    mTop += t; yaz(m, 4, ad); if (t) yaz(m, 5, para(t)); m++
  }
  yaz(m, 4, { v: 'TOPLAMLAR', s: kalin }); yaz(m, 5, para(mTop)); m++
  for (const x of a.masraflar.filter((x) => x.aciklama)) { yaz(m, 4, x.aciklama); yaz(m, 5, para(Number(x.tutar))); m++ }
  // kasa özeti
  const h = a.hesap
  const nakitGiren = Number(h.olmasi_gereken) - Number(h.devir)
  const ozet: [string, number][] = [
    ['KASA DEVRİ', Number(h.devir)], ['NAKİT KASAYA GİREN', nakitGiren], ['KREDİ K. KASAYA GİREN', a.kartToplam], ...(a.avans ? [['   BUNUN AVANSI', a.avans] as [string, number]] : []),
    ['TOPLAM', Number(h.devir) + nakitGiren + a.kartToplam], ['', 0],
    ['BANKAYA YATMASI GEREKEN', Number(h.olmasi_gereken)], ['BANKAYA YATAN', a.banka], ['', 0],
    ['ERTESİ GÜNE DEVİR', Number(h.devir) + a.sayilan - a.banka], ['SAYILAN NAKİT', a.sayilan],
  ]
  ozet.forEach(([t, v], i) => { if (t) { yaz(2 + i, 7, t); yaz(2 + i, 8, para(v)) } })
  // küpür
  yaz(10, 14, { v: 'ADET', s: kalin }); yaz(10, 15, { v: 'TOPLAM', s: kalin })
  ;KUPURLER.forEach((k, i) => { const n = a.kupur[String(k)] ?? 0; yaz(11 + i, 13, k); yaz(11 + i, 14, n || ''); yaz(11 + i, 15, para(n * k)) })
  yaz(17, 15, para(a.sayilan))
  const satir = grid.map((g) => Array.from({ length: Math.max(16, g.length) }, (_, i) => g[i] ?? ''))
  const ws = XLSX.utils.aoa_to_sheet(satir as never)
  ws['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 3 }, { wch: 28 }, { wch: 12 }, { wch: 3 }, { wch: 26 }, { wch: 14 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, String(new Date(a.gun).getDate()))
  const url = URL.createObjectURL(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const l = document.createElement('a'); l.href = url; l.download = `${String(new Date(a.gun).getDate()).padStart(2, '0')}_Hesap.xlsx`; l.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
