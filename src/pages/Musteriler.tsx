import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import Tel from '../components/Tel'
import { aramaMetni, tl, tarih, saat, telefonGoster, adSoyad, hataMetni } from '../lib/format'
import type { Musteri, Adres, Sonuc } from '../lib/useSiparis'
import Ekstre from '../components/Ekstre'
import { AdresPencere, TelefonPencere } from '../components/MusteriIslemleri'
import { FaturaSecimi, YeniMusteri } from './SiparisAl'

type Kart = Musteri & { vergi_dairesi: string | null; vergi_no: string | null; grup_id: number | null }
type Fiyat = { urun_id: number; ad: string; grup: string | null; grup_sira: number; fiyat: number; normal_fiyat: number; kaynak: 'ozel' | 'grup' | 'normal' }
type Sekme = 'bilgi' | 'fiyat' | 'adres' | 'gecmis'
// "1.750" → 1750, "1750,50" → 1750.5, "1750.5" → 1750.5
const sayi = (v: string) => {
  const t = v.trim().replace(/\s|₺/g, '')
  if (!t) return null
  const d = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, '')
  const n = Number(d)
  return Number.isFinite(n) ? n : null
}

export default function Musteriler({ yonetici, ilk }: { yonetici: boolean; ilk?: number }) {
  const [q, setQ] = useState('')
  const [sonuc, setSonuc] = useState<Sonuc[]>([])
  const [ozelliler, setOzelliler] = useState<{ id: number; ad: string; adet: number }[] | null>(null)
  const [secili, setSecili] = useState<number | null>(() => ilk ?? (Number(new URLSearchParams(location.search).get('musteri')) || null))
  const [yeniAcik, setYeniAcik] = useState(false)

  useEffect(() => {
    if (q.trim().length < 2) { setSonuc([]); return }
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data }) => setSonuc(((data ?? []) as Sonuc[]).slice(0, 30))), 300)
    return () => clearTimeout(t)
  }, [q])
  const ozelleriGoster = async () => {
    const { data } = await sb.from('ozel_fiyat').select('musteri_id, musteri(ad, soyad, unvan)')
    const m = new Map<number, { id: number; ad: string; adet: number }>()
    for (const r of (data ?? []) as unknown as { musteri_id: number; musteri: { ad: string | null; soyad: string | null; unvan: string | null } }[]) {
      const x = m.get(r.musteri_id) ?? { id: r.musteri_id, ad: adSoyad(r.musteri), adet: 0 }; x.adet++; m.set(r.musteri_id, x)
    }
    setOzelliler([...m.values()].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')))
  }

  return (
    <main className="sayfa" style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 360px) 1fr', gap: 16, alignItems: 'start' }}>
      <section className="kart">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>Müşteri Yönetimi</h1>
          <button className="dugme ana" onClick={() => setYeniAcik(true)}>+ Yeni</button>
        </div>
        <input className="giris-kutu" autoFocus value={q} onChange={(e) => { setQ(e.target.value); setOzelliler(null) }} placeholder="Ad, telefon ya da MAVA kodu" />
        <button className="dugme" onClick={ozelleriGoster}>Özel Fiyatı Olan Müşteriler</button>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: '70vh', overflow: 'auto' }}>
          {ozelliler ? ozelliler.map((o) => (
            <button key={o.id} className="sonuc" style={secili === o.id ? { background: 'var(--mavi-acik)' } : undefined} onClick={() => setSecili(o.id)}><span>{o.ad}</span><span className="soluk">{o.adet} Özel Fiyat</span></button>
          )) : sonuc.map((x) => (
            <button key={x.id} className="sonuc" style={{ flexDirection: 'column', alignItems: 'flex-start', ...(secili === x.id ? { background: 'var(--mavi-acik)' } : {}) }} onClick={() => setSecili(x.id)}>
              <span><b>{adSoyad(x)}</b>{x.grup && x.grup !== 'NORMAL' ? <small className="soluk"> · {x.grup}</small> : null}</span>
              <small className="soluk">{[telefonGoster(x.telefon), x.semt, x.adres].filter(Boolean).join(' · ')}</small>
            </button>
          ))}
          {ozelliler?.length === 0 && <p className="soluk">Özel fiyatı olan müşteri yok.</p>}
          {!ozelliler && q.trim().length >= 2 && sonuc.length === 0 && <p className="soluk">Bulunamadı.</p>}
        </div>
      </section>
      {secili ? <MusteriKarti key={secili} id={secili} yonetici={yonetici} /> : <section className="kart"><p className="soluk">Soldan bir müşteri arayıp seçin.</p></section>}
      {yeniAcik && <YeniMusteri ilk={q} kapat={() => setYeniAcik(false)} acildi={(id) => { setYeniAcik(false); setSecili(id) }} />}
    </main>
  )
}

function MusteriKarti({ id, yonetici }: { id: number; yonetici: boolean }) {
  const [m, setM] = useState<Kart | null>(null)
  const [gruplar, setGruplar] = useState<{ id: number; ad: string }[]>([])
  const [bakiye, setBakiye] = useState<number | null>(null)
  const [sekme, setSekme] = useState<Sekme>('bilgi')
  const [pencere, setPencere] = useState<'' | 'ekstre' | 'telefon' | 'adres'>('')
  const [adres, setAdres] = useState<Adres | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const [k, b] = await Promise.all([
      sb.from('musteri').select('id, aktif, mava_kodu, ad, soyad, unvan, cari_verilir, fatura_ister, notlar, vergi_dairesi, vergi_no, grup_id, grup:musteri_grubu(ad), adresler:adres(id, tip, metin, tarif, apartman, dis_kapi, ic_kapi, varsayilan, enlem, boylam, semt(id, ad), mahalle(ad), sokak(ad)), telefonlar:musteri_telefon(numara, ana)').eq('id', id).single(),
      sb.rpc('musteri_bakiye', { p_musteri: id }),
    ])
    if (k.error) { hataKaydet(k.error); setHata(hataMetni(k.error)); return }
    const mm = k.data as unknown as Kart
    mm.adresler.sort((a, b) => Number(b.varsayilan) - Number(a.varsayilan))
    setM(mm); setBakiye(b.error ? null : Number(b.data))
  }, [id])
  useEffect(() => { yukle(); sb.from('musteri_grubu').select('id, ad').order('id').then(({ data }) => setGruplar(data ?? [])) }, [yukle])
  if (hata) return <section className="kart"><div className="uyari kirmizi">{hata}</div></section>
  if (!m) return <section className="kart"><p>Yükleniyor…</p></section>
  return (
    <section className="kart">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <h2 style={{ fontSize: 20, margin: 0 }}>{adSoyad(m)} {!m.aktif && <span className="etiket kirmizi">Pasif</span>}</h2>
          <span className="soluk">{[m.mava_kodu && `MAVA ${m.mava_kodu}`, m.grup?.ad, m.cari_verilir ? 'Veresiye verilir' : 'Peşin', m.fatura_ister && 'Fatura ister'].filter(Boolean).join(' · ')}</span>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="soluk kucuk">Bakiye</div>
          <b style={{ fontSize: 20, color: (bakiye ?? 0) > 0 ? 'var(--kirmizi)' : 'var(--yesil)' }}>{bakiye != null ? tl(bakiye) : '—'}</b>
          <div><button className="dugme" onClick={() => setPencere('ekstre')}>Ekstre</button></div>
        </div>
      </div>
      <div className="secim" style={{ maxWidth: 620 }}>
        {([['bilgi', 'Bilgiler'], ['fiyat', 'Özel Fiyatlar'], ['adres', 'Adres ve Telefon'], ['gecmis', 'Siparişler']] as [Sekme, string][]).map(([k, ad]) =>
          <button key={k} className={sekme === k ? 'acik' : ''} onClick={() => setSekme(k)}>{ad}</button>)}
      </div>
      {sekme === 'bilgi' ? <Bilgiler m={m} gruplar={gruplar} bitti={yukle} />
        : sekme === 'fiyat' ? <OzelFiyatlar m={m} yonetici={yonetici} />
        : sekme === 'adres' ? (
          <>
            <table className="liste">
              <thead><tr><th>Adres</th><th>Semt</th><th>Konum</th><th /></tr></thead>
              <tbody>{m.adresler.map((a) => (
                <tr key={a.id}>
                  <td>{a.varsayilan && <span className="etiket mavi">Varsayılan</span>} {a.tip ? <b>{a.tip}: </b> : null}{a.metin}{[a.apartman, a.dis_kapi && `No ${a.dis_kapi}`, a.ic_kapi && `D ${a.ic_kapi}`].filter(Boolean).length ? ` · ${[a.apartman, a.dis_kapi && `No ${a.dis_kapi}`, a.ic_kapi && `D ${a.ic_kapi}`].filter(Boolean).join(' · ')}` : ''}{a.tarif && <div className="soluk">Tarif: {a.tarif}</div>}</td>
                  <td>{[a.semt?.ad, a.mahalle?.ad].filter(Boolean).join(' / ')}</td>
                  <td>{a.enlem ? <a href={`https://www.google.com/maps?q=${a.enlem},${a.boylam}`} target="_blank" rel="noreferrer">Haritada</a> : <span className="soluk">yok</span>}</td>
                  <td><button className="dugme" onClick={() => { setAdres(a); setPencere('adres') }}>Düzenle</button></td>
                </tr>
              ))}</tbody>
            </table>
            <button className="dugme" style={{ alignSelf: 'flex-start' }} onClick={() => { setAdres(null); setPencere('adres') }}>+ Yeni Adres</button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <b>Telefonlar:</b>{m.telefonlar.map((t) => <span key={t.numara} className={`etiket ${t.ana ? 'mavi' : ''}`}><Tel no={t.numara} /></span>)}
              <button className="dugme" onClick={() => setPencere('telefon')}>Telefonları Düzenle</button>
            </div>
          </>
        ) : <Gecmis id={m.id} />}
      {pencere === 'ekstre' && <Ekstre musteri={m} kapat={() => setPencere('')} />}
      {pencere === 'telefon' && <TelefonPencere musteri={m} kapat={() => setPencere('')} degisti={yukle} />}
      {pencere === 'adres' && <AdresPencere musteri={m} adres={adres} kapat={() => setPencere('')} kaydedildi={() => { setPencere(''); yukle() }} />}
    </section>
  )
}

function Bilgiler({ m, gruplar, bitti }: { m: Kart; gruplar: { id: number; ad: string }[]; bitti: () => void }) {
  const [f, setF] = useState({ ad: m.ad ?? '', soyad: m.soyad ?? '', unvan: m.unvan ?? '', grup_id: m.grup_id, cari_verilir: m.cari_verilir, fatura_ister: m.fatura_ister, aktif: m.aktif, vergi_dairesi: m.vergi_dairesi ?? '', vergi_no: m.vergi_no ?? '', notlar: m.notlar ?? '' })
  const [durum, setDurum] = useState<{ t: string; m: string } | null>(null)
  const yaz = (a: Partial<typeof f>) => { setF((x) => ({ ...x, ...a })); setDurum(null) }
  const kaydet = async () => {
    if (!f.ad.trim() && !f.unvan.trim()) { setDurum({ t: 'kirmizi', m: 'Ad ya da ünvan yazın.' }); return }
    const { error } = await sb.from('musteri').update({
      ad: f.ad.trim() || null, soyad: f.soyad.trim() || null, unvan: f.unvan.trim() || null, grup_id: f.grup_id, cari_verilir: f.cari_verilir, fatura_ister: f.fatura_ister, aktif: f.aktif,
      vergi_dairesi: f.vergi_dairesi.trim() || null, vergi_no: f.vergi_no.trim() || null, notlar: f.notlar.trim() || null,
    }).eq('id', m.id)
    if (error) { hataKaydet(error); setDurum({ t: 'kirmizi', m: hataMetni(error) }) } else { setDurum({ t: 'yesil', m: 'Kaydedildi.' }); bitti() }
  }
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label className="alan">AD<input className="giris-kutu" value={f.ad} onChange={(e) => yaz({ ad: e.target.value })} /></label>
        <label className="alan">SOYAD<input className="giris-kutu" value={f.soyad} onChange={(e) => yaz({ soyad: e.target.value })} /></label>
        <label className="alan">ÜNVAN (firma)<input className="giris-kutu" value={f.unvan} onChange={(e) => yaz({ unvan: e.target.value })} /></label>
        <label className="alan">MÜŞTERİ GRUBU
          <select className="giris-kutu" value={f.grup_id ?? ''} onChange={(e) => yaz({ grup_id: Number(e.target.value) || null })}>
            <option value="">—</option>{gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
          </select>
        </label>
        <label className="alan">VERGİ DAİRESİ<input className="giris-kutu" value={f.vergi_dairesi} onChange={(e) => yaz({ vergi_dairesi: e.target.value })} /></label>
        <label className="alan">VERGİ / TC NO<input className="giris-kutu" value={f.vergi_no} onChange={(e) => yaz({ vergi_no: e.target.value })} /></label>
      </div>
      <label className="alan">MÜŞTERİ NOTU (sipariş alırken görünür)<textarea className="giris-kutu" rows={2} value={f.notlar} onChange={(e) => yaz({ notlar: e.target.value })} /></label>
      <FaturaSecimi ister={f.fatura_ister} sec={(v) => yaz({ fatura_ister: v })} />
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={f.cari_verilir} onChange={(e) => yaz({ cari_verilir: e.target.checked })} />Veresiye (cari) verilir</label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={f.aktif} onChange={(e) => yaz({ aktif: e.target.checked })} />Aktif</label>
      </div>
      {durum && <div className={`uyari ${durum.t}`}>{durum.m}</div>}
      <button className="dugme ana" style={{ alignSelf: 'flex-start' }} onClick={kaydet}>Kaydet</button>
    </>
  )
}

function OzelFiyatlar({ m, yonetici }: { m: Kart; yonetici: boolean }) {
  const [liste, setListe] = useState<Fiyat[] | null>(null)
  const [ozel, setOzel] = useState<Record<number, number>>({})
  const [grup, setGrup] = useState<Record<number, number>>({})
  const [mesaj, setMesaj] = useState<{ t: string; m: string } | null>(null)
  const yukle = useCallback(async () => {
    const [f, o, g] = await Promise.all([
      sb.rpc('musteri_fiyatlari', { p_musteri: m.id }),
      sb.from('ozel_fiyat').select('urun_id, fiyat').eq('musteri_id', m.id),
      m.grup_id ? sb.from('grup_fiyat').select('urun_id, fiyat').eq('grup_id', m.grup_id) : Promise.resolve({ data: [] }),
    ])
    setListe((f.data ?? []) as Fiyat[])
    setOzel(Object.fromEntries(((o.data ?? []) as { urun_id: number; fiyat: number }[]).map((x) => [x.urun_id, Number(x.fiyat)])))
    setGrup(Object.fromEntries(((g.data ?? []) as { urun_id: number; fiyat: number }[]).map((x) => [x.urun_id, Number(x.fiyat)])))
  }, [m.id, m.grup_id])
  useEffect(() => { yukle() }, [yukle])
  const kaydet = async (u: Fiyat, deger: string) => {
    const n = sayi(deger), eski = ozel[u.urun_id] ?? null
    if (n === eski) return
    if (n != null && n < 0) { setMesaj({ t: 'kirmizi', m: 'Fiyat eksi olamaz.' }); return }
    const { error } = n == null
      ? await sb.from('ozel_fiyat').delete().eq('musteri_id', m.id).eq('urun_id', u.urun_id)
      : await sb.from('ozel_fiyat').upsert({ musteri_id: m.id, urun_id: u.urun_id, fiyat: n, guncellendi: new Date().toISOString() })
    if (error) { hataKaydet(error); setMesaj({ t: 'kirmizi', m: hataMetni(error) }) } else { setMesaj({ t: 'yesil', m: n == null ? `${u.ad}: özel fiyat kaldırıldı.` : `${u.ad}: özel fiyat ${tl(n)} kaydedildi.` }); yukle() }
  }
  if (!liste) return <p>Yükleniyor…</p>
  const sag = { textAlign: 'right' as const }
  return (
    <>
      <p className="soluk" style={{ margin: 0 }}>Sipariş alırken önce özel fiyat, yoksa grup fiyatı ({m.grup?.ad ?? 'grup yok'}), yoksa normal fiyat kullanılır. Özel fiyatı yazıp kutudan çıkınca kaydedilir; kutuyu boşaltırsanız kalkar.</p>
      {!yonetici && <div className="uyari">Özel fiyatı sadece müdür değiştirebilir.</div>}
      {mesaj && <div className={`uyari ${mesaj.t}`}>{mesaj.m}</div>}
      <table className="liste">
        <thead><tr><th>Ürün</th><th style={sag}>Normal</th><th style={sag}>Grup fiyatı</th><th style={sag}>Özel fiyat</th><th style={sag}>Geçerli</th></tr></thead>
        <tbody>{liste.map((u, i) => [
          i === 0 || liste[i - 1].grup !== u.grup ? <tr key={`g${u.urun_id}`}><td colSpan={5} style={{ background: 'var(--zemin2)', fontWeight: 700 }}>{u.grup ?? 'Diğer'}</td></tr> : null,
          <tr key={u.urun_id}>
            <td>{u.ad}</td>
            <td style={sag}>{tl(u.normal_fiyat)}</td>
            <td style={sag}>{grup[u.urun_id] != null ? tl(grup[u.urun_id]) : ''}</td>
            <td style={sag}><input key={`${u.urun_id}-${ozel[u.urun_id] ?? ''}`} className="giris-kutu" style={{ padding: '4px 6px', width: 100, textAlign: 'right', fontWeight: ozel[u.urun_id] != null ? 700 : undefined, borderColor: ozel[u.urun_id] != null ? 'var(--turuncu)' : undefined }}
              disabled={!yonetici} inputMode="decimal" defaultValue={ozel[u.urun_id] != null ? String(ozel[u.urun_id]) : ''} onBlur={(e) => kaydet(u, e.target.value)} /></td>
            <td style={{ ...sag, fontWeight: 700 }}>{tl(u.fiyat)} <small className="soluk">{u.kaynak === 'ozel' ? 'özel' : u.kaynak === 'grup' ? 'grup' : ''}</small></td>
          </tr>,
        ])}</tbody>
      </table>
    </>
  )
}

function Gecmis({ id }: { id: number }) {
  const [liste, setListe] = useState<{ id: number; fis_no: number; durum: string; tip: string; olusturuldu: string; notlar: string | null; cozum: string | null; satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[] }[] | null>(null)
  useEffect(() => {
    sb.from('siparis').select('id, fis_no, durum, tip, olusturuldu, notlar, cozum, satirlar:siparis_satir(adet, birim_fiyat, urun(ad))').eq('musteri_id', id).order('olusturuldu', { ascending: false }).limit(50)
      .then(({ data }) => setListe((data ?? []) as unknown as NonNullable<typeof liste>))
  }, [id])
  if (!liste) return <p>Yükleniyor…</p>
  if (!liste.length) return <p className="soluk">Yeni sistemde siparişi yok.</p>
  const DURUM: Record<string, string> = { yeni: 'Bekliyor', teslim: 'Teslim', iptal: 'İptal' }
  return (
    <table className="liste">
      <thead><tr><th>Tarih</th><th>Fiş</th><th>Ürünler</th><th style={{ textAlign: 'right' }}>Tutar</th><th>Durum</th></tr></thead>
      <tbody>{liste.map((s) => (
        <tr key={s.id} style={{ opacity: s.durum === 'iptal' ? 0.5 : 1 }}>
          <td>{tarih(s.olusturuldu)} {saat(s.olusturuldu)}</td><td>{s.fis_no}</td>
          <td>{s.tip === 'ariza' ? <span style={{ color: 'var(--ariza)' }}><b>Arıza:</b> {s.notlar}{s.cozum ? ` → ${s.cozum}` : ''}</span> : s.satirlar.map((x) => `${x.urun?.ad ?? ''} ×${Number(x.adet)}`).join(', ')}</td>
          <td style={{ textAlign: 'right' }}>{s.tip === 'ariza' ? '' : tl(s.satirlar.reduce((t, x) => t + Number(x.adet) * Number(x.birim_fiyat), 0))}</td>
          <td>{DURUM[s.durum] ?? s.durum}</td>
        </tr>
      ))}</tbody>
    </table>
  )
}
