import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { aramaMetni, tl, saat, adSoyad, hataMetni, telefonGoster } from '../lib/format'
import { paraTopla } from '../lib/hesapla'
import { DepoBuyuk, kontrolSonucu, type Kontrol } from '../components/DepoKontrol'
import './klasik.css'

type Satir = { plasiyer_id: number; personel: string; ciro: number; nakit: number; banka: number; cek: number; indirim: number; pos: Record<string, number>; siparisten_tahsil: number; veresiye: number; cariden_tahsil: number; toplam_tahsilat: number; balans: number; masraf: number; teslim_nakit: number; fazla?: number }
type KasaHesap = { devir: number; devir_gunu: string | null; nakit_giren: number; nakit_masraf: number; olmasi_gereken: number; sayilan: number | null; kupurler: Record<string, number> | null; kapandi: string | null; dukkan_nakit: number; plasiyer_hesap: number; diger_giris: number; diger_cikis: number }
type Masraf = { id: number; zaman: string; aciklama: string | null; tutar: number; odeme: string; kalem: { ad: string } | null; plasiyer: { ad: string } | null }

const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const sayi = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const KUPURLER = [200, 100, 50, 20, 10, 5, 1, 0.5]
const odemeAd: Record<string, string> = { kasadan_nakit: 'Kasadan nakit', kart: 'Kart', plasiyer_odedi: 'Plasiyer ödedi' }

export default function Kasa({ tupHesabi }: { tupHesabi: () => void }) {
  const [gun, setGun] = useState(bugun())
  const [depo, setDepo] = useState<number | ''>('')
  const [depolar, setDepolar] = useState<{ id: number; ad: string }[]>([])
  const [poslar, setPoslar] = useState<string[]>([])
  const [satirlar, setSatirlar] = useState<Satir[] | null>(null)
  const [hesap, setHesap] = useState<KasaHesap | null>(null)
  const [masraflar, setMasraflar] = useState<Masraf[]>([])
  const [hata, setHata] = useState('')
  const [tahsilatAcik, setTahsilatAcik] = useState(false)

  useEffect(() => {
    sb.from('depo').select('id, ad').eq('tur', 'plasiyer').order('ad').then(({ data }) => setDepolar(data ?? []))
    sb.from('pos').select('ad').eq('aktif', true).order('id').then(({ data }) => setPoslar((data ?? []).map((p) => p.ad)))
  }, [])

  const yukle = useCallback(async () => {
    setHata('')
    const [r, k, m] = await Promise.all([
      sb.rpc('gunluk_kasa', { p_gun: gun, p_depo: depo || null }),
      sb.rpc('kasa_hesabi', { p_gun: gun }),
      sb.from('masraf').select('id, zaman, aciklama, tutar, odeme, kalem:masraf_kalemi(ad), plasiyer:plasiyer_id(ad)').eq('gun', gun).order('zaman'),
    ])
    const e = r.error ?? k.error ?? m.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setSatirlar((r.data ?? []) as Satir[])
    setHesap(((k.data ?? []) as KasaHesap[])[0] ?? null)
    setMasraflar((m.data ?? []) as unknown as Masraf[])
  }, [gun, depo])
  useEffect(() => { yukle() }, [yukle])

  const gorunen = (satirlar ?? []).filter((s) => Number(s.ciro) || Number(s.toplam_tahsilat) || Number(s.indirim) || Number(s.masraf))
  const toplam = (k: keyof Satir) => gorunen.reduce((x, s) => x + Number(s[k] ?? 0), 0)
  const posToplam = (ad: string) => gorunen.reduce((x, s) => x + Number(s.pos?.[ad] ?? 0), 0)
  const renk = (n: number) => (n < 0 ? '#B91C1C' : n > 0 ? '#166534' : undefined)

  return (
    <div className="klasik">
      <div className="k-baslik">Günlük Kasa</div>
      <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ textAlign: 'center', fontWeight: 400, fontSize: 22, color: '#2C3E50' }}>GÜNLÜK KASA RAPORU</h2>
        <div style={{ display: 'flex', gap: 0, flexWrap: 'wrap', alignItems: 'center' }}>
          <select className="k-kutu" style={{ width: 190 }} value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')} aria-label="Depo">
            <option value="">ANA DEPO (tümü)</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
          </select>
          <input className="k-kutu" style={{ width: 165 }} type="date" value={gun} onChange={(e) => setGun(e.target.value)} aria-label="Tarih" />
          <button className="k-btn kirmizi" style={{ height: 33 }} onClick={yukle}>Ara</button>
          <button className="k-btn mavi" style={{ height: 33, marginLeft: 'auto' }} onClick={() => setTahsilatAcik(true)}>+ Tahsilat ekle</button>
        </div>
        {hata && <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>}

        <div style={{ overflowX: 'auto', background: '#fff' }}>
          <table className="k-tablo kasa">
            <thead><tr>
              <th>PERSONEL</th><th>CİRO</th><th>NAKİT</th><th>BANKA</th><th>ÇEK SENET</th><th>İNDİRİM</th>
              {poslar.map((p) => <th key={p}>{p.toLocaleUpperCase('tr-TR')}</th>)}
              <th>SİPARİŞTEN TAHSİL EDİLEN</th><th>SİPARİŞTEN VERESİYE VERİLEN</th><th>SİPARİŞTEN FAZLA ALINAN</th><th>CARİDEN TAHSİL</th><th>TOPLAM TAHSİLAT</th><th>BALANS</th><th>PLASİYER MASRAFI</th><th>TESLİM EDECEĞİ NAKİT</th>
            </tr></thead>
            <tbody>
              {gorunen.map((s) => (
                <tr key={s.plasiyer_id}>
                  <td>{s.personel.toLocaleUpperCase('tr-TR')}</td><td>{sayi(s.ciro)}</td><td>{sayi(s.nakit)}</td><td>{sayi(s.banka)}</td><td>{sayi(s.cek)}</td><td>{sayi(s.indirim)}</td>
                  {poslar.map((p) => <td key={p}>{sayi(s.pos?.[p])}</td>)}
                  <td>{sayi(s.siparisten_tahsil)}</td><td>{sayi(s.veresiye)}</td><td>{sayi(s.fazla)}</td><td>{sayi(s.cariden_tahsil)}</td><td>{sayi(s.toplam_tahsilat)}</td>
                  <td style={{ color: renk(Number(s.balans)), fontWeight: 700 }}>{sayi(s.balans)}</td>
                  <td style={{ color: Number(s.masraf) ? '#991B1B' : undefined }}>{sayi(s.masraf)}</td><td style={{ fontWeight: 700 }}>{sayi(s.teslim_nakit)}</td>
                </tr>
              ))}
              {satirlar && gorunen.length === 0 && <tr><td colSpan={14 + poslar.length} style={{ textAlign: 'center' }}>Bu gün için kayıt yok</td></tr>}
            </tbody>
            {gorunen.length > 0 && <tfoot><tr>
              <td>TOPLAMLAR</td><td>{sayi(toplam('ciro'))}</td><td>{sayi(toplam('nakit'))}</td><td>{sayi(toplam('banka'))}</td><td>{sayi(toplam('cek'))}</td><td>{sayi(toplam('indirim'))}</td>
              {poslar.map((p) => <td key={p}>{sayi(posToplam(p))}</td>)}
              <td>{sayi(toplam('siparisten_tahsil'))}</td><td>{sayi(toplam('veresiye'))}</td><td>{sayi(toplam('fazla'))}</td><td>{sayi(toplam('cariden_tahsil'))}</td><td>{sayi(toplam('toplam_tahsilat'))}</td><td>{sayi(toplam('balans'))}</td><td>{sayi(toplam('masraf'))}</td><td>{sayi(toplam('teslim_nakit'))}</td>
            </tr></tfoot>}
          </table>
        </div>
        <span style={{ fontSize: 12, color: '#2C3E50' }}>Ciro = o gün teslim edilen siparişler. Veresiye ve fazla alınan her siparişte ayrı hesaplanır; birinin fazlası başkasının eksiğini kapatmaz. Balans = toplam tahsilat − ciro = cariden tahsil + fazla alınan − veresiye. Teslim edeceği nakit = nakit tahsilat − plasiyerin cebinden ödediği masraf.</span>

        {!depo && <PlasiyerHesaplari gun={gun} yenile={yukle} />}
        {!depo && hesap && <KasaBolumu gun={gun} hesap={hesap} masraflar={masraflar} yenile={yukle} personel={gorunen} poslar={poslar} />}

        <button className="k-btn mavi" style={{ alignSelf: 'center', padding: '10px 22px' }} onClick={tupHesabi}>Günlük Tüp Hesabını aç</button>
      </div>
      {tahsilatAcik && <TahsilatPencere kapat={() => setTahsilatAcik(false)} bitti={() => { setTahsilatAcik(false); yukle() }} />}
    </div>
  )
}

function KasaBolumu({ gun, hesap, masraflar, yenile, personel, poslar }: { gun: string; hesap: KasaHesap; masraflar: Masraf[]; yenile: () => void; personel: Satir[]; poslar: string[] }) {
  const [banka, setBanka] = useState('')
  useEffect(() => { sb.from('kasa_gunu').select('bankaya_yatan').eq('gun', gun).maybeSingle().then(({ data }) => setBanka(data && Number(data.bankaya_yatan) ? String(data.bankaya_yatan) : '')) }, [gun, hesap.kapandi])
  const bankaTutar = Number(banka.replace(/\./g, '').replace(',', '.')) || 0
  const kartToplam = personel.reduce((x, p) => x + poslar.reduce((y, ad) => y + Number(p.pos?.[ad] ?? 0), 0) + Number(p.banka ?? 0), 0)
  const kalmasiGereken = Number(hesap.olmasi_gereken) - bankaTutar
  const bankaKaydet = async () => {
    const { error } = await sb.from('kasa_gunu').upsert({ gun, devir: hesap.devir, bankaya_yatan: bankaTutar }, { onConflict: 'gun' })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) }
  }
  const [kalemler, setKalemler] = useState<{ id: number; ad: string }[]>([])
  const [m, setM] = useState({ kalem_id: '', aciklama: '', tutar: '', odeme: 'kasadan_nakit', plasiyer_id: '' })
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [kupur, setKupur] = useState<Record<string, number>>(hesap.kupurler ?? {})
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('masraf_kalemi').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setKalemler(data ?? []))
    sb.from('plasiyer').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setPlasiyerler(data ?? [])) }, [])
  useEffect(() => { setKupur(hesap.kupurler ?? {}) }, [hesap.kupurler, gun])

  const sayilan = useMemo(() => KUPURLER.reduce((x, k) => x + k * (kupur[String(k)] ?? 0), 0), [kupur])
  const kapali = !!hesap.kapandi
  const nakitGiren = Number(hesap.olmasi_gereken) - Number(hesap.devir)
  const fark = sayilan - nakitGiren
  const kasaKalan = Number(hesap.devir) + sayilan - bankaTutar

  const masrafEkle = async () => {
    const tutar = Number(m.tutar.replace(/\./g, '').replace(',', '.'))
    if (!m.kalem_id || !(tutar > 0)) return setHata('Kalem ve tutar girin.')
    if (m.odeme === 'plasiyer_odedi' && !m.plasiyer_id) return setHata('Masrafı hangi plasiyer ödedi? Plasiyer seçin.')
    const { error } = await sb.from('masraf').insert({ gun, kalem_id: Number(m.kalem_id), aciklama: m.aciklama || null, tutar, odeme: m.odeme, plasiyer_id: m.odeme === 'plasiyer_odedi' ? Number(m.plasiyer_id) : null })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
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
    const { error } = await sb.from('kasa_gunu').upsert({ gun, devir: hesap.devir, sayilan: kasaKalan, kupurler: kupur, bankaya_yatan: bankaTutar, kapatan: u.user?.id, kapandi: new Date().toISOString() })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else yenile()
  }
  const ac = async () => {
    if (!confirm('Kapanmış kasa tekrar açılsın mı?')) return
    const { error } = await sb.from('kasa_gunu').update({ kapandi: null }).eq('gun', gun)
    if (error) setHata(hataMetni(error)); else yenile()
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
      <section style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h3 style={{ color: '#2C3E50', fontSize: 16 }}>MASRAFLAR</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, background: '#2C3E50', padding: 8 }}>
          <select className="k-kutu" style={{ flex: '1 1 140px' }} value={m.kalem_id} onChange={(e) => setM({ ...m, kalem_id: e.target.value })} aria-label="Masraf kalemi">
            <option value="">Kalem seçin</option>{kalemler.map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
          </select>
          <input className="k-kutu" style={{ flex: '2 1 200px' }} placeholder="Açıklama" value={m.aciklama} onChange={(e) => setM({ ...m, aciklama: e.target.value })} />
          <input className="k-kutu" style={{ flex: '1 1 100px', textAlign: 'right' }} placeholder="Tutar" inputMode="decimal" value={m.tutar} onChange={(e) => setM({ ...m, tutar: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && masrafEkle()} />
          <select className="k-kutu" style={{ flex: '1 1 140px' }} value={m.odeme} onChange={(e) => setM({ ...m, odeme: e.target.value })} aria-label="Ödeme">
            <option value="kasadan_nakit">Kasadan nakit</option><option value="kart">Kart</option><option value="plasiyer_odedi">Plasiyer ödedi</option>
          </select>
          {m.odeme === 'plasiyer_odedi' && (
            <select className="k-kutu" style={{ flex: '1 1 150px' }} value={m.plasiyer_id} onChange={(e) => setM({ ...m, plasiyer_id: e.target.value })} aria-label="Ödeyen plasiyer">
              <option value="">Hangi plasiyer?</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
            </select>
          )}
          <button className="k-btn turuncu" onClick={masrafEkle}>Ekle</button>
        </div>
        <div style={{ background: '#fff' }}>
          <table className="k-tablo sol">
            <thead><tr><th>SAAT</th><th>KALEM</th><th>AÇIKLAMA</th><th>ÖDEME</th><th>TUTAR</th><th></th></tr></thead>
            <tbody>
              {masraflar.map((x) => <tr key={x.id}><td>{saat(x.zaman)}</td><td>{x.kalem?.ad}</td><td>{x.aciklama}</td><td>{odemeAd[x.odeme]}{x.plasiyer ? ` · ${x.plasiyer.ad}` : ''}</td><td>{sayi(x.tutar)}</td>
                <td><button className="k-btn kirmizi" style={{ padding: '2px 8px' }} onClick={() => masrafSil(x.id)} aria-label="Masrafı sil">✕</button></td></tr>)}
              {masraflar.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center' }}>Masraf yok</td></tr>}
            </tbody>
            <tfoot><tr><td colSpan={4}>TOPLAM</td><td>{sayi(masraflar.reduce((x, y) => x + Number(y.tutar), 0))}</td><td></td></tr></tfoot>
          </table>
        </div>
        <KalemOzeti kalemler={kalemler} masraflar={masraflar} />
        {hata && <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>}
        <SatisDisi gun={gun} yenile={yenile} />
        <button className="k-btn yesil" style={{ alignSelf: 'flex-start' }} onClick={() => hesapExcel({ gun, hesap, masraflar, kalemler, personel, poslar, banka: bankaTutar, kupur, sayilan, kartToplam })}>⬇ Excel (akşam hesap düzeni)</button>
      </section>

      <section style={{ flex: '1 1 320px', maxWidth: 400, background: '#fff', border: '2px solid #2C3E50', padding: 14, display: 'flex', flexDirection: 'column', gap: 7, fontSize: 14, color: '#2C3E50' }}>
        <h3 style={{ fontSize: 16 }}>KASA HESABI {kapali && <span className="etiket yesil">Kapandı {saat(hesap.kapandi)}</span>}</h3>
        <div className="k-hesap"><span>Devir{hesap.devir_gunu ? ` (${new Date(hesap.devir_gunu).toLocaleDateString('tr-TR')})` : ''}</span><b>{sayi(hesap.devir)}</b></div>
        <div className="k-hesap" style={{ color: '#166534' }}><span>+ Dükkan nakit tahsilatı</span><b>{sayi(hesap.dukkan_nakit)}</b></div>
        <div className="k-hesap" style={{ color: '#166534' }}><span>+ Plasiyerlerden alınan hesap</span><b>{sayi(hesap.plasiyer_hesap)}</b></div>
        {Number(hesap.diger_giris) > 0 && <div className="k-hesap" style={{ color: '#166534' }}><span>+ Satış dışı giriş</span><b>{sayi(hesap.diger_giris)}</b></div>}
        <div className="k-hesap" style={{ color: '#991B1B' }}><span>− Kasadan nakit masraf</span><b>{sayi(hesap.nakit_masraf)}</b></div>
        {Number(hesap.diger_cikis) > 0 && <div className="k-hesap" style={{ color: '#991B1B' }}><span>− Satış dışı çıkış</span><b>{sayi(hesap.diger_cikis)}</b></div>}
        <div className="k-hesap" style={{ borderTop: '1px solid #D5DAE0', paddingTop: 6 }}><span>Bankaya yatması gereken</span><b style={{ fontSize: 16 }}>{sayi(hesap.olmasi_gereken)}</b></div>
        <div className="k-hesap" style={{ color: '#991B1B', alignItems: 'center' }}><span>− Bankaya yatan</span>
          <input className="k-kutu" style={{ width: 120, height: 28, textAlign: 'right' }} inputMode="decimal" disabled={kapali} placeholder="0" value={banka} onChange={(e) => setBanka(e.target.value)} onBlur={bankaKaydet} aria-label="Bankaya yatan" /></div>
        <div className="k-hesap"><span>Ertesi güne devir</span><b style={{ fontSize: 18 }}>{sayi(kapali ? Number(hesap.sayilan) : kalmasiGereken)}</b></div>
        <div className="k-hesap" style={{ fontSize: 12, color: '#5B6B7C' }}><span>Bilgi: kredi kartı ile giren (bankaya geçer)</span><span>{sayi(kartToplam)}</span></div>
        <div style={{ fontWeight: 700, marginTop: 6 }}>Günün nakdi · küpür sayımı</div>
        <div className="k-hesap"><span>Nakit kasaya giren (masraf düşülmüş)</span><b>{sayi(nakitGiren)}</b></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: '6px 10px' }}>
          {KUPURLER.map((k) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 50, textAlign: 'right', fontWeight: 700 }}>{k < 1 ? '50 kr' : `${k} ₺`}</span><span>×</span>
              <input className="k-kutu" style={{ width: 64, height: 28, textAlign: 'right' }} type="number" min={0} disabled={kapali} value={kupur[String(k)] ?? ''}
                onChange={(e) => setKupur({ ...kupur, [String(k)]: Math.max(0, parseInt(e.target.value, 10) || 0) })} aria-label={`${k} adedi`} />
            </label>
          ))}
        </div>
        <div className="k-hesap"><span>Sayılan</span><b style={{ fontSize: 18 }}>{sayi(sayilan)}</b></div>
        <div className="k-hesap" style={{ padding: '6px 8px', background: fark === 0 ? '#E7F5EC' : '#FDE8E8', color: fark === 0 ? '#166534' : '#991B1B' }}>
          <span>Fark</span><b>{fark === 0 ? 'Tamam' : `${fark > 0 ? '+' : ''}${sayi(fark)}`}</b></div>
        {kapali ? <button className="k-btn beyaz" onClick={ac}>Kasayı tekrar aç</button> : <button className="k-btn yesil" onClick={kapat}>✓ Günü kapat</button>}
        <span style={{ fontSize: 12 }}>Küpürle sadece günün nakdi sayılır. Ertesi güne devir = devir + sayılan nakit − bankaya yatan (pazar atlanır).</span>
      </section>
    </div>
  )
}

export function TahsilatPencere({ kapat, bitti, plasiyer, musteriBaslangic }: { kapat: () => void; bitti: () => void; plasiyer?: number; musteriBaslangic?: { id: number; ad: string | null; soyad: string | null } }) {
  const [q, setQ] = useState('')
  const [sonuc, setSonuc] = useState<{ id: number; ad: string | null; soyad: string | null; telefon: string | null; semt: string | null }[]>([])
  const [musteri, setMusteri] = useState<{ id: number; ad: string | null; soyad: string | null } | null>(null)
  const [bakiye, setBakiye] = useState<number | null>(null)
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  const [f, setF] = useState({ tutar: '', yontem: 'nakit', pos: '', plasiyer: plasiyer ? String(plasiyer) : '', aciklama: '' })
  const [hata, setHata] = useState('')
  useEffect(() => {
    sb.from('plasiyer').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setPlasiyerler(data ?? []))
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
  }, [])
  useEffect(() => {
    if (musteri || q.trim().length < 2) { setSonuc([]); return }
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data }) => setSonuc(data ?? [])), 300)
    return () => clearTimeout(t)
  }, [q, musteri])
  const sec = async (m: { id: number; ad: string | null; soyad: string | null }) => {
    setMusteri(m); setSonuc([])
    // Plasiyerin telefonundan açıldıysa bakiyesi gizlenen müşteride gösterilmez
    const { data } = await sb.rpc(plasiyer ? 'plasiyer_bakiye' : 'musteri_bakiye', { p_musteri: m.id }); setBakiye(data == null ? null : Number(data))
  }
  useEffect(() => { if (musteriBaslangic) sec(musteriBaslangic) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const kaydet = async () => {
    const tutar = Number(f.tutar.replace(/\./g, '').replace(',', '.'))
    if (!musteri) return setHata('Müşteri seçin.')
    if (!(tutar > 0)) return setHata('Tutar girin.')
    if (['kart', 'havale'].includes(f.yontem) && !f.pos) return setHata('Hangi banka olduğunu seçin.')
    const { error } = await sb.from('tahsilat').insert({ musteri_id: musteri.id, tutar, yontem: f.yontem, pos_id: ['kart', 'havale'].includes(f.yontem) ? Number(f.pos) : null, plasiyer_id: Number(f.plasiyer) || null, aciklama: f.aciklama || 'Cariden tahsilat' })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Tahsilat ekle">
        <h2 style={{ fontSize: 18 }}>Tahsilat ekle (cariden)</h2>
        {!musteri ? (
          <>
            <input className="giris-kutu" autoFocus placeholder="Müşteri: telefon, isim…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="sonuclar" style={{ maxHeight: 240 }}>{sonuc.map((s) => <button key={s.id} className="sonuc" onClick={() => sec(s)}><span><b>{adSoyad(s)}</b> <span className="soluk kucuk">{telefonGoster(s.telefon)} · {s.semt}</span></span></button>)}</div>
          </>
        ) : (
          <div className="uyari turuncu" style={{ display: 'flex', justifyContent: 'space-between' }}><b>{adSoyad(musteri)}</b><span>Bakiye: {bakiye != null ? tl(bakiye) : '—'}</span><button className="dugme" style={{ padding: '2px 8px' }} onClick={() => setMusteri(null)}>Değiştir</button></div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <label className="alan" style={{ flex: 1 }}>Tutar<input className="giris-kutu" inputMode="decimal" value={f.tutar} onChange={(e) => setF({ ...f, tutar: e.target.value })} /></label>
          <label className="alan" style={{ flex: 1 }}>Şekli<select className="giris-kutu" value={f.yontem} onChange={(e) => setF({ ...f, yontem: e.target.value })}>
            <option value="nakit">Nakit</option><option value="kart">Kredi kartı</option><option value="havale">Banka</option><option value="cek">Çek / senet</option><option value="indirim">İndirim</option></select></label>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {['kart', 'havale'].includes(f.yontem) && <label className="alan" style={{ flex: 1 }}>Hangi banka?<select className="giris-kutu" value={f.pos} onChange={(e) => setF({ ...f, pos: e.target.value })}><option value="">Seçin</option>{poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>}
          <label className="alan" style={{ flex: 1 }}>Personel<select className="giris-kutu" value={f.plasiyer} onChange={(e) => setF({ ...f, plasiyer: e.target.value })}><option value="">—</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>
        </div>
        <label className="alan">Açıklama<input className="giris-kutu" value={f.aciklama} onChange={(e) => setF({ ...f, aciklama: e.target.value })} /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="dugme" onClick={kapat}>Vazgeç</button><button className="dugme ana" onClick={kaydet}>Kaydet</button></div>
      </div>
    </div>
  )
}

type HesapDurum = { plasiyer_id: number; plasiyer: string; son_hesap: string | null; son_tutar: number | null; acik_gun: number; ilk_acik_gun: string | null; teslim_etmeli: number }
type HesapGun = { gun: string; nakit: number; masraf: number; teslim: number }
type Teslim = { id: number; zaman: string; tutar: number; kart: Record<string, number> | null; aciklama: string | null; plasiyer: { ad: string } | null }

function PlasiyerHesaplari({ gun, yenile }: { gun: string; yenile: () => void }) {
  const [liste, setListe] = useState<HesapDurum[]>([])
  const [bugunAlinan, setBugunAlinan] = useState<Teslim[]>([])
  const [secili, setSecili] = useState<HesapDurum | null>(null)
  const [gunSonu, setGunSonu] = useState<Record<number, { zaman: string; notu: string | null; posFark: number | null }>>({})
  const [depo, setDepo] = useState<Record<number, DepoBilgi>>({})
  const [kart, setKart] = useState<Record<number, number>>({})
  const [depoSec, setDepoSec] = useState<number | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const [d, t] = await Promise.all([
      sb.rpc('plasiyer_hesap_durumu', { p_gun: gun }),
      sb.from('hesap_teslim').select('id, zaman, tutar, kart, aciklama, plasiyer:plasiyer_id(ad)').eq('gun', gun).order('zaman'),
    ])
    const e = d.error ?? t.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    setListe((d.data ?? []) as HesapDurum[]); setBugunAlinan((t.data ?? []) as unknown as Teslim[])
    const [gs, gk, ps, dk, dg, pl] = await Promise.all([
      sb.from('plasiyer_gun_sonu').select('plasiyer_id, pos, zaman, notu').eq('gun', gun),
      sb.rpc('gunluk_kasa', { p_gun: gun }),
      sb.from('pos').select('id, ad'),
      sb.rpc('depo_kontrol', { p_gun: gun }),
      sb.from('depo_sayim_gonderim').select('depo_id, zaman, islem_notu').eq('gun', gun),
      sb.from('plasiyer').select('id, ad, depo:kendi_depo(id, ad)').eq('aktif', true).order('id'),
    ])
    const pd = (pl.data ?? []) as unknown as { id: number; ad: string; depo: { id: number; ad: string }[] }[]
    if (dk.error) hataKaydet(dk.error)
    else setDepo(Object.fromEntries(pd.flatMap((p) => {
      const x = p.depo?.[0]; if (!x) return []
      const g = (dg.data ?? []).find((y) => y.depo_id === x.id)
      return [[p.id, { id: x.id, ad: x.ad, zaman: g?.zaman ?? null, notu: g?.islem_notu ?? null, kisi: pd.filter((y) => y.depo?.[0]?.id === x.id).map((y) => y.ad).join(', '), satirlar: ((dk.data ?? []) as Kontrol[]).filter((y) => y.depo_id === x.id) }]]
    })))
    const posAd = Object.fromEntries((ps.data ?? []).map((p) => [String(p.id), p.ad as string]))
    const sistem = Object.fromEntries(((gk.data ?? []) as Satir[]).map((x) => [x.plasiyer_id, x.pos ?? {}]))
    setKart(Object.fromEntries(Object.entries(sistem).map(([id, x]) => [id, Object.values(x).reduce((a, b) => a + Number(b), 0)])))
    setGunSonu(Object.fromEntries((gs.data ?? []).map((x) => {
      const girilen = Object.entries((x.pos ?? {}) as Record<string, number>)
      // POS fişi − sistemdeki kart (yalnız fişi girilen POS'lar için)
      const posFark = girilen.length ? girilen.reduce((t, [id, v]) => t + Number(v) - Number(sistem[x.plasiyer_id]?.[posAd[id]] ?? 0), 0) : null
      return [x.plasiyer_id, { zaman: x.zaman, notu: x.notu, posFark }]
    })))
  }, [gun])
  useEffect(() => { yukle() }, [yukle])
  const bitti = () => { setSecili(null); yukle(); yenile() }
  const sil = async (id: number) => {
    if (!confirm('Bu hesap teslimi silinsin mi?')) return
    const { error } = await sb.from('hesap_teslim').delete().eq('id', id)
    if (error) setHata(hataMetni(error)); else { yukle(); yenile() }
  }
  const gorunen = liste.filter((x) => Number(x.teslim_etmeli) || x.acik_gun || x.son_hesap || kart[x.plasiyer_id] || depo[x.plasiyer_id]?.zaman)
  const gunAd = (g: string) => new Date(g).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' })
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h3 style={{ color: '#2C3E50', fontSize: 16 }}>PLASİYER HESAPLARI</h3>
      <div style={{ overflowX: 'auto', background: '#fff' }}>
        <table className="k-tablo sol">
          <thead><tr><th>PLASİYER</th><th>SON HESAP</th><th>HESAP VERMEDİĞİ GÜN</th><th>TESLİM EDECEĞİ NAKİT</th><th>KREDİ KARTI</th><th>GÜN SONU</th><th>DEPO SAYIMI</th><th></th></tr></thead>
          <tbody>
            {gorunen.map((x) => (
              <tr key={x.plasiyer_id}>
                <td>{x.plasiyer.toLocaleUpperCase('tr-TR')}</td>
                <td>{x.son_hesap ? `${new Date(x.son_hesap).toLocaleDateString('tr-TR')} ${saat(x.son_hesap)} · ${sayi(x.son_tutar)}` : '—'}</td>
                <td style={{ color: x.acik_gun >= 2 ? '#B91C1C' : undefined, fontWeight: x.acik_gun >= 2 ? 700 : undefined }}>{x.acik_gun ? `${x.acik_gun} gün (${gunAd(x.ilk_acik_gun!)}’den beri)` : '—'}</td>
                <td style={{ fontWeight: 700 }}>{sayi(x.teslim_etmeli)}</td>
                <td>{kart[x.plasiyer_id] ? sayi(kart[x.plasiyer_id]) : '—'}</td>
                <td>{gunSonu[x.plasiyer_id] ? <>Gönderdi {saat(gunSonu[x.plasiyer_id].zaman)}{gunSonu[x.plasiyer_id].posFark != null && (Math.abs(gunSonu[x.plasiyer_id].posFark!) < 0.01 ? ' · POS tutuyor' : <b style={{ color: '#B45309' }}> · POS farkı {sayi(gunSonu[x.plasiyer_id].posFark)}</b>)}{gunSonu[x.plasiyer_id].notu ? <span style={{ fontSize: 11 }}> · {gunSonu[x.plasiyer_id].notu}</span> : ''}</> : '—'}</td>
                <td>{depo[x.plasiyer_id] ? <button className="db-git" onClick={() => { setDepoSec(depo[x.plasiyer_id].id); document.getElementById('depo-karsilastirma')?.scrollIntoView({ behavior: 'smooth' }) }}><DepoOzet d={depo[x.plasiyer_id]} /></button> : '—'}</td>
                <td><button className="k-btn mavi" style={{ padding: '3px 10px' }} onClick={() => setSecili(x)}>Hesap al</button></td>
              </tr>
            ))}
            {gorunen.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center' }}>Teslim edilecek plasiyer hesabı yok</td></tr>}
          </tbody>
        </table>
      </div>
      {bugunAlinan.length > 0 && (
        <div style={{ fontSize: 13, color: '#2C3E50' }}>
          <b>Bu gün alınan hesaplar: </b>
          {bugunAlinan.map((t) => <span key={t.id} style={{ marginRight: 12 }}>{t.plasiyer?.ad} nakit {sayi(t.tutar)} ₺{t.kart && ` · kart ${sayi(Object.values(t.kart).reduce((a, b) => a + Number(b), 0))} ₺`} ({saat(t.zaman)}) <button className="k-btn kirmizi" style={{ padding: '0 6px' }} onClick={() => sil(t.id)} aria-label="Hesap teslimini sil">✕</button></span>)}
        </div>
      )}
      <span style={{ fontSize: 12, color: '#2C3E50' }}>Teslim etmesi gereken = topladığı nakit − cebinden ödediği masraf − önceden teslim ettiği. Eksik ya da fazla verirse fark bir sonraki hesaba devreder.</span>
      {hata && <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>}
      <DepoKarsilastirma depo={depo} sec={depoSec} setSec={setDepoSec} />
      {secili && <HesapAlPencere gun={gun} d={secili} kapat={() => setSecili(null)} bitti={bitti} />}
    </section>
  )
}

type DepoBilgi = { id: number; ad: string; zaman: string | null; notu: string | null; kisi: string; satirlar: Kontrol[] }
function DepoOzet({ d }: { d?: DepoBilgi }) {
  if (!d) return <>—</>
  if (!d.zaman) return <span style={{ color: '#B45309' }}>Göndermedi</span>
  const s = kontrolSonucu(d.satirlar)
  if (!s) return <>Gönderdi {saat(d.zaman)} · ilk sayım</>
  if (!s.dolu.length && !s.toplam.length) return <b style={{ color: '#166534' }}>✓ Tutuyor</b>
  return <span style={{ color: '#B91C1C', fontWeight: 700, fontSize: 12 }}>{s.dolu.length > 0 && <>Dolu: {s.dolu.join(', ')}<br /></>}{s.toplam.length > 0 && <>Dolu + boş: {s.toplam.join(', ')}</>}</span>
}

// Seçilen deponun ürün ürün karşılaştırması; ilk açılışta farkı olan depo gelir
function DepoKarsilastirma({ depo, sec, setSec }: { depo: Record<number, DepoBilgi>; sec: number | null; setSec: (id: number) => void }) {
  const liste = [...new Map(Object.values(depo).map((x) => [x.id, x])).values()].sort((a, b) => a.id - b.id)
  if (!liste.length) return null
  const renk = (x: DepoBilgi) => { if (!x.zaman) return 'yok'; const s = kontrolSonucu(x.satirlar); return !s ? 'ilk' : s.dolu.length || s.toplam.length ? 'kotu' : 'iyi' }
  const x = liste.find((y) => y.id === sec) ?? liste.find((y) => renk(y) === 'kotu') ?? liste.find((y) => y.zaman) ?? liste[0]
  return (
    <section id="depo-karsilastirma" className="db">
      <h3>DEPO KARŞILAŞTIRMASI</h3>
      <div className="db-depolar">{liste.map((y) => <button key={y.id} className={`${renk(y)}${y.id === x.id ? ' acik' : ''}`} aria-pressed={y.id === x.id} onClick={() => setSec(y.id)}>{y.ad}<small>{{ yok: 'Göndermedi', ilk: 'İlk sayım', kotu: 'Fark var', iyi: 'Tutuyor' }[renk(y)]}</small></button>)}</div>
      <div className="db-kutu">
        <div className="db-bas"><b>{x.ad}</b><span>{x.kisi}</span><span>{x.zaman ? `Sayım ${saat(x.zaman)}` : ''}</span></div>
        {!x.zaman ? <p className="db-bilgi">Bu gün için depo sayımı gönderilmedi.</p> : <DepoBuyuk satirlar={x.satirlar} />}
        {x.notu && <p className="db-bilgi"><b>Sayım notu:</b> {x.notu}</p>}
      </div>
    </section>
  )
}

type PosKart = { id: number; ad: string; sistem: number }
function HesapAlPencere({ gun, d, kapat, bitti }: { gun: string; d: HesapDurum; kapat: () => void; bitti: () => void }) {
  const [gunler, setGunler] = useState<(HesapGun & { kart: number })[] | null>(null)
  const [kartlar, setKartlar] = useState<PosKart[]>([])
  const [kartAlindi, setKartAlindi] = useState(false) // aynı gün ikinci hesapta kart yeniden sorulmaz
  const [fis, setFis] = useState<Record<number, string>>({})
  const [tutar, setTutar] = useState('')
  const [aciklama, setAciklama] = useState('')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  useEffect(() => {
    let iptal = false
    ;(async () => {
      const [n, h, ps] = await Promise.all([
        sb.rpc('plasiyer_nakit_gunleri', { p_plasiyer: d.plasiyer_id, p_bitis: gun }),
        sb.from('hesap_teslim').select('gun, kart').eq('plasiyer_id', d.plasiyer_id).lte('gun', gun).order('gun', { ascending: false }).limit(20),
        sb.from('pos').select('id, ad, aktif').order('id'),
      ])
      const e = n.error ?? h.error ?? ps.error
      if (e) { hataKaydet(e); if (!iptal) setHata(hataMetni(e)); return }
      // Son hesaptan sonraki günler; hiç hesap alınmamışsa açık ilk günden (en çok 14 gün)
      const once = (h.data ?? []).map((x) => x.gun as string), sonGun = once.find((x) => x < gun), gunEkle = (g: string, k: number) => new Date(+new Date(g) + k * 864e5).toISOString().slice(0, 10)
      let bas = once.includes(gun) ? gun : sonGun ? gunEkle(sonGun, 1) : d.ilk_acik_gun ?? gun
      if (bas < gunEkle(gun, -13)) bas = gunEkle(gun, -13)
      const tarihler: string[] = []; for (let g = bas; g <= gun; g = gunEkle(g, 1)) tarihler.push(g)
      const [kasalar, gs] = await Promise.all([
        Promise.all(tarihler.map((g) => sb.rpc('gunluk_kasa', { p_gun: g }))),
        sb.from('plasiyer_gun_sonu').select('gun, pos').eq('plasiyer_id', d.plasiyer_id).gte('gun', bas).lte('gun', gun),
      ])
      const e2 = kasalar.find((x) => x.error)?.error ?? gs.error
      if (e2) { hataKaydet(e2); if (!iptal) setHata(hataMetni(e2)); return }
      if (iptal) return
      const pos = kasalar.map((x) => ((x.data ?? []) as Satir[]).find((y) => y.plasiyer_id === d.plasiyer_id)?.pos ?? {})
      const nakit = (n.data ?? []) as HesapGun[]
      setGunler([...new Set([...tarihler, ...nakit.filter((x) => x.gun >= (d.ilk_acik_gun ?? bas)).map((x) => x.gun)])].sort().map((g) => {
        const x = nakit.find((y) => y.gun === g), k = pos[tarihler.indexOf(g)] ?? {}
        return { gun: g, nakit: Number(x?.nakit ?? 0), masraf: Number(x?.masraf ?? 0), teslim: Number(x?.teslim ?? 0), kart: Object.values(k).reduce((a, b) => a + Number(b), 0) }
      }).filter((x) => x.nakit || x.masraf || x.teslim || x.kart || x.gun === gun))
      const yazilan: Record<number, number> = {}
      for (const x of gs.data ?? []) for (const [id, v] of Object.entries((x.pos ?? {}) as Record<string, number>)) yazilan[Number(id)] = (yazilan[Number(id)] ?? 0) + Number(v)
      setKartlar((ps.data ?? []).map((p) => ({ id: p.id, ad: p.ad, sistem: pos.reduce((t, x) => t + Number(x[p.ad] ?? 0), 0), aktif: p.aktif })).filter((p) => p.aktif || p.sistem))
      setFis(Object.fromEntries(Object.entries(yazilan).map(([id, v]) => [id, String(v).replace('.', ',')])))
      setKartAlindi((h.data ?? []).some((x) => x.gun === gun && x.kart))
    })()
    return () => { iptal = true }
  }, [d, gun])
  const oku = paraTopla
  const toplamli = (s: string) => /\d\s*[+-]/.test(s)
  const girilen = oku(tutar) ?? NaN
  // Yazılan POS'larda fiş sistemden azsa o tutar nakit alınmış demektir: nakit o kadar fazla gelmeli
  const yazili = kartAlindi ? [] : kartlar.flatMap((p) => { const v = oku(fis[p.id] ?? ''); return v == null ? [] : [{ ...p, v }] })
  const posFark = yazili.length ? Math.round(yazili.reduce((t, p) => t + p.v - p.sistem, 0) * 100) / 100 : null
  const olmasi = Number(d.teslim_etmeli) - (posFark ?? 0)
  const fark = girilen - olmasi
  const kaydet = async () => {
    if (!tutar.trim() || !(girilen >= 0)) return setHata('Saydığınız nakdi yazın; nakit yoksa 0 yazın.')
    if (yazili.some((p) => !(p.v >= 0))) return setHata('Kart tutarlarını kontrol edin.')
    setBekle(true)
    const { error } = await sb.from('hesap_teslim').insert({ plasiyer_id: d.plasiyer_id, gun, tutar: girilen, aciklama: aciklama || null, ...(yazili.length ? { kart: Object.fromEntries(yazili.map((p) => [p.id, p.v])), kart_fark: posFark } : {}) })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere hesap-al" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Hesap al">
        <h2 style={{ fontSize: 18 }}>Hesap al · {d.plasiyer}</h2>
        <table className="k-tablo sol" style={{ fontSize: 13 }}>
          <thead><tr><th>GÜN</th><th>NAKİT</th><th>MASRAF</th><th>TESLİM</th><th>KREDİ KARTI</th></tr></thead>
          <tbody>{gunler?.map((x) => <tr key={x.gun}><td>{new Date(x.gun).toLocaleDateString('tr-TR')}</td><td>{sayi(x.nakit)}</td><td>{x.masraf ? `−${sayi(x.masraf)}` : ''}</td><td>{x.teslim ? `−${sayi(x.teslim)}` : ''}</td><td>{x.kart ? sayi(x.kart) : ''}</td></tr>)}</tbody>
        </table>
        {gunler && (kartAlindi ? <div className="uyari yesil">Bu günün kredi kartı önceki hesapta alındı.</div> : (
          <table className="k-tablo sol hesap-kart" style={{ fontSize: 13 }}>
            <thead><tr><th>KREDİ KARTI</th><th>SİSTEMDE</th><th>POS FİŞİ</th><th>FARK</th></tr></thead>
            <tbody>
              {kartlar.map((p) => { const v = oku(fis[p.id] ?? ''), f = v == null ? null : v - p.sistem; return (
                <tr key={p.id}><td>{p.ad}</td><td>{sayi(p.sistem)}</td>
                  <td><input className="giris-kutu" inputMode="tel" placeholder="500+1000+" aria-label={`${p.ad} POS fişi`} value={fis[p.id] ?? ''} onChange={(e) => { setHata(''); setFis({ ...fis, [p.id]: e.target.value }) }} />{toplamli(fis[p.id] ?? '') && <div className="hk-toplam">{Number.isNaN(v) ? 'Kontrol edin' : `= ${sayi(v)}`}</div>}</td>
                  <td>{f == null || Number.isNaN(f) ? '' : Math.abs(f) < 0.01 ? <b style={{ color: '#166534' }}>Tutuyor</b> : <b style={{ color: f < 0 ? '#B91C1C' : '#B45309' }}>{sayi(Math.abs(f))} {f < 0 ? 'eksik' : 'fazla'}</b>}</td></tr>
              ) })}
              <tr><td><b>Toplam</b></td><td><b>{sayi(kartlar.reduce((t, p) => t + p.sistem, 0))}</b></td><td><b>{yazili.length ? sayi(yazili.reduce((t, p) => t + p.v, 0)) : ''}</b></td><td></td></tr>
            </tbody>
          </table>
        ))}
        {posFark != null && Math.abs(posFark) >= 0.01 && <div className="uyari turuncu">POS fişi sistemden {sayi(Math.abs(posFark))} ₺ {posFark < 0 ? 'az: bu tutar nakit alınmış, nakit o kadar fazla gelmeli.' : 'fazla: bu tutar kartla alınmış, nakit o kadar az gelmeli.'}</div>}
        <div className="hesap-teyit">
          <div><span>Olması gereken nakit</span><b>{sayi(olmasi)} ₺</b></div>
          <label><span>Alınan nakit (saydığınız)</span><input className="giris-kutu" inputMode="tel" autoFocus value={tutar} onChange={(e) => { setHata(''); setTutar(e.target.value) }} placeholder="500+1000+" />{toplamli(tutar) && <span className="hk-toplam">{Number.isNaN(girilen) ? 'Kontrol edin' : `= ${sayi(girilen)} ₺`}</span>}</label>
        </div>
        {tutar && !Number.isNaN(girilen) && (Math.abs(fark) < 0.01
          ? <div className="uyari yesil">Tutuyor.</div>
          : <div className={`uyari ${fark < 0 ? 'kirmizi' : 'turuncu'}`}>{fark < 0 ? `${sayi(-fark)} ₺ eksik. Plasiyerin bir sonraki hesabına eklenir.` : `${sayi(fark)} ₺ fazla. Bir sonraki hesabından düşülür.`}</div>)}
        <label className="alan">Not<input className="giris-kutu" value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder="İsteğe bağlı" /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle || !gunler || !tutar.trim()} onClick={kaydet}>Teyit et</button>
        </div>
      </div>
    </div>
  )
}

type Diger = { id: number; zaman: string; yon: 'giris' | 'cikis'; tutar: number; aciklama: string }
function SatisDisi({ gun, yenile }: { gun: string; yenile: () => void }) {
  const [liste, setListe] = useState<Diger[]>([])
  const [f, setF] = useState({ yon: 'giris', aciklama: '', tutar: '' })
  const [hata, setHata] = useState('')
  const yukle = useCallback(() => { sb.from('kasa_diger').select('id, zaman, yon, tutar, aciklama').eq('gun', gun).order('zaman').then(({ data }) => setListe((data ?? []) as Diger[])) }, [gun])
  useEffect(() => { yukle() }, [yukle])
  const ekle = async () => {
    const tutar = Number(f.tutar.replace(/\./g, '').replace(',', '.'))
    if (!f.aciklama.trim()) return setHata('Açıklama yazın: kimden geldi, nereye gitti?')
    if (!(tutar > 0)) return setHata('Tutar girin.')
    const { error } = await sb.from('kasa_diger').insert({ gun, yon: f.yon, tutar, aciklama: f.aciklama.trim() })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setF({ ...f, aciklama: '', tutar: '' }); yukle(); yenile()
  }
  const sil = async (id: number) => {
    if (!confirm('Kayıt silinsin mi?')) return
    const { error } = await sb.from('kasa_diger').delete().eq('id', id)
    if (error) setHata(hataMetni(error)); else { yukle(); yenile() }
  }
  return (
    <>
      <h3 style={{ color: '#2C3E50', fontSize: 16, marginTop: 8 }}>SATIŞ DIŞI NAKİT GİRİŞ / ÇIKIŞ</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, background: '#2C3E50', padding: 8 }}>
        <select className="k-kutu" style={{ flex: '1 1 120px' }} value={f.yon} onChange={(e) => setF({ ...f, yon: e.target.value })} aria-label="Yön">
          <option value="giris">Kasaya giren</option><option value="cikis">Kasadan çıkan</option>
        </select>
        <input className="k-kutu" style={{ flex: '3 1 220px' }} placeholder="Açıklama (zorunlu)" value={f.aciklama} onChange={(e) => setF({ ...f, aciklama: e.target.value })} />
        <input className="k-kutu" style={{ flex: '1 1 100px', textAlign: 'right' }} placeholder="Tutar" inputMode="decimal" value={f.tutar} onChange={(e) => setF({ ...f, tutar: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && ekle()} />
        <button className="k-btn turuncu" onClick={ekle}>Ekle</button>
      </div>
      <div style={{ background: '#fff' }}>
        <table className="k-tablo sol">
          <thead><tr><th>SAAT</th><th>YÖN</th><th>AÇIKLAMA</th><th>TUTAR</th><th></th></tr></thead>
          <tbody>
            {liste.map((x) => <tr key={x.id}><td>{saat(x.zaman)}</td><td style={{ color: x.yon === 'giris' ? '#166534' : '#991B1B', fontWeight: 700 }}>{x.yon === 'giris' ? 'Giren' : 'Çıkan'}</td><td>{x.aciklama}</td><td>{x.yon === 'cikis' ? '−' : ''}{sayi(x.tutar)}</td>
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
    <div style={{ background: '#fff', padding: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '2px 18px', fontSize: 13, color: '#2C3E50' }}>
      {adlar.map((ad) => { const t = toplam(ad); return <div key={ad} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dotted #D5DAE0', opacity: t ? 1 : 0.55 }}><span>{ad}</span><b>{t ? sayi(t) : '–'}</b></div> })}
    </div>
  )
}

async function hesapExcel(a: { gun: string; hesap: KasaHesap; masraflar: Masraf[]; kalemler: { id: number; ad: string }[]; personel: Satir[]; poslar: string[]; banka: number; kupur: Record<string, number>; sayilan: number; kartToplam: number }) {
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
    ['KASA DEVRİ', Number(h.devir)], ['NAKİT KASAYA GİREN', nakitGiren], ['KREDİ K. KASAYA GİREN', a.kartToplam],
    ['TOPLAM', Number(h.devir) + nakitGiren + a.kartToplam], ['', 0],
    ['BANKAYA YATMASI GEREKEN', Number(h.olmasi_gereken)], ['BANKAYA YATAN', a.banka], ['', 0],
    ['ERTESİ GÜNE DEVİR', Number(h.devir) + a.sayilan - a.banka], ['SAYILAN NAKİT', a.sayilan],
  ]
  ozet.forEach(([t, v], i) => { if (t) { yaz(2 + i, 7, t); yaz(2 + i, 8, para(v)) } })
  // küpür
  yaz(10, 14, { v: 'ADET', s: kalin }); yaz(10, 15, { v: 'TOPLAM', s: kalin })
  ;[200, 100, 50, 20, 10, 5, 1, 0.5].forEach((k, i) => { const n = a.kupur[String(k)] ?? 0; yaz(11 + i, 13, k); yaz(11 + i, 14, n || ''); yaz(11 + i, 15, para(n * k)) })
  yaz(19, 15, para(a.sayilan))
  const satir = grid.map((g) => Array.from({ length: Math.max(16, g.length) }, (_, i) => g[i] ?? ''))
  const ws = XLSX.utils.aoa_to_sheet(satir as never)
  ws['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 3 }, { wch: 28 }, { wch: 12 }, { wch: 3 }, { wch: 26 }, { wch: 14 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, String(new Date(a.gun).getDate()))
  const url = URL.createObjectURL(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const l = document.createElement('a'); l.href = url; l.download = `${String(new Date(a.gun).getDate()).padStart(2, '0')}_Hesap.xlsx`; l.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
