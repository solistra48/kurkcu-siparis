import CepAyari from '../components/CepAyari'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl, tarih, saat, sayiOku } from '../lib/format'

type Urun = {
  id: number; kod: string | null; ad: string; grup_id: number | null; normal_fiyat: number | null; alis_fiyati: number | null
  birim: string; kdv: number; barkod: string | null; kritik_stok: number | null; aciklama: string | null
  sira: number; aktif: boolean; bos_doner: boolean; guncellendi: string
}
type Grup = { id: number; ad: string; sira: number }
type MGrup = { id: number; ad: string }
type GFiyat = { grup_id: number; urun_id: number; fiyat: number }
type Sekme = 'semtpl' | 'stok' | 'grup' | 'fiyat' | 'mgrup' | 'plasiyer' | 'diger' | 'personel' | 'cep'
const SEKMELER: [Sekme, string][] = [['stok', 'Stok kartları'], ['grup', 'Ürün grupları'], ['fiyat', 'Grup fiyatları'], ['mgrup', 'Müşteri grupları'], ['semtpl', 'Semt – kullanıcı'], ['plasiyer', 'Plasiyer ve depolar'], ['diger', 'Masraf ve POS'], ['cep', 'Cep telefonu'], ['personel', 'Personel ve kullanıcılar']]
const BIRIMLER = ['Adet', 'Kg', 'Litre', 'Koli', 'Paket', 'Metre']
const gunIst = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const sayi = sayiOku
const kar = (u: { normal_fiyat: number | null; alis_fiyati: number | null }) =>
  u.normal_fiyat && u.alis_fiyati ? Math.round(((Number(u.normal_fiyat) - Number(u.alis_fiyati)) / Number(u.alis_fiyati)) * 1000) / 10 : null

export default function Tanimlar({ yonetici, alt, setAlt }: { yonetici: boolean; alt: string; setAlt: (s: string) => void }) {
  const sekme: Sekme = SEKMELER.find(([k]) => k === alt)?.[0] ?? 'stok'
  const setSekme = (k: Sekme) => setAlt(k)
  return (
    <main className="sayfa" style={{ maxWidth: 1200, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 20, marginRight: 'auto' }}>Tanımlar</h1>
        <div className="secim" style={{ minWidth: 640 }}>
          {SEKMELER.map(([k, ad]) => <button key={k} className={sekme === k ? 'acik' : ''} onClick={() => setSekme(k)}>{ad}</button>)}
        </div>
      </div>
      {!yonetici && sekme !== 'cep' && <div className="uyari">Tanımları görebilirsiniz; değiştirmek için yönetici girişi gerekir.</div>}
      {sekme === 'stok' ? <StokKartlari yonetici={yonetici} />
        : sekme === 'grup' ? <UrunGruplari yonetici={yonetici} />
        : sekme === 'fiyat' ? <GrupFiyatlari yonetici={yonetici} />
        : sekme === 'mgrup' ? <BasitListe tablo="musteri_grubu" baslik="Müşteri grupları" yonetici={yonetici} aktifVar={false} aciklama="Müşteri grubunun fiyatları 'Grup fiyatları' sekmesinden girilir. Müşterinin grubu müşteri kartından değiştirilir." />
        : sekme === 'semtpl' ? <SemtKullanici yonetici={yonetici} />
        : sekme === 'plasiyer' ? <Plasiyerler yonetici={yonetici} />
        : sekme === 'cep' ? <CepAyari />
        : sekme === 'personel' ? (yonetici ? <Personeller /> : <p className="soluk">Bu bölümü sadece yönetici görebilir.</p>)
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
            <BasitListe tablo="masraf_kalemi" baslik="Masraf kalemleri" yonetici={yonetici} aktifVar aciklama="Pasif kalem masraf girişinde görünmez, eski kayıtlarda kalır." />
            <BasitListe tablo="pos" baslik="POS cihazları" yonetici={yonetici} aktifVar aciklama="Pasif POS gün sonu ve teslimde görünmez." />
          </div>}
    </main>
  )
}

function useTemel() {
  const [urunler, setUrunler] = useState<Urun[] | null>(null)
  const [gruplar, setGruplar] = useState<Grup[]>([])
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const [u, g] = await Promise.all([
      sb.from('urun').select('*').order('sira').order('ad'),
      sb.from('urun_grubu').select('*').order('sira'),
    ])
    const e = u.error ?? g.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)) }
    setUrunler((u.data ?? []) as Urun[]); setGruplar((g.data ?? []) as Grup[])
  }, [])
  useEffect(() => { yukle() }, [yukle])
  return { urunler, gruplar, hata, yukle }
}

// ---------- Stok kartları ----------
function StokKartlari({ yonetici }: { yonetici: boolean }) {
  const { urunler, gruplar, hata, yukle } = useTemel()
  const [q, setQ] = useState('')
  const [grup, setGrup] = useState<number | ''>('')
  const [pasif, setPasif] = useState(false)
  const [duzenle, setDuzenle] = useState<Urun | 'yeni' | null>(null)
  const [stok, setStok] = useState<Record<number, { dolu: number; bos: number }>>({})
  useEffect(() => {
    Promise.all([sb.rpc('depo_durum', { p_gun: gunIst() }), sb.rpc('diger_stok')]).then(([{ data }, diger]) => {
      const m: Record<number, { dolu: number; bos: number }> = {}
      for (const r of (diger.data ?? []) as { urun_id: number; adet: number }[]) (m[r.urun_id] ??= { dolu: 0, bos: 0 }).dolu += r.adet
      for (const r of (data ?? []) as { urun_id: number; beklenen_dolu: number; beklenen_bos: number }[]) {
        const x = (m[r.urun_id] ??= { dolu: 0, bos: 0 }); x.dolu += r.beklenen_dolu; x.bos += r.beklenen_bos
      }
      setStok(m)
    })
  }, [])
  const gorunen = useMemo(() => (urunler ?? []).filter((u) =>
    (pasif || u.aktif) && (!grup || u.grup_id === grup) &&
    (!q.trim() || `${u.ad} ${u.kod ?? ''} ${u.barkod ?? ''}`.toLocaleLowerCase('tr-TR').includes(q.trim().toLocaleLowerCase('tr-TR')))), [urunler, q, grup, pasif])
  const grupAd = (id: number | null) => gruplar.find((g) => g.id === id)?.ad ?? '—'
  const sag = { textAlign: 'right' as const }
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="giris-kutu" style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, kod ya da barkod ara" />
        <select className="giris-kutu" style={{ width: 'auto' }} value={grup} onChange={(e) => setGrup(Number(e.target.value) || '')} aria-label="Grup">
          <option value="">Tüm gruplar</option>{gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
        </select>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={pasif} onChange={(e) => setPasif(e.target.checked)} />Pasifleri de göster</label>
        {yonetici && <button className="dugme ana" style={{ marginLeft: 'auto' }} onClick={() => setDuzenle('yeni')}>+ Yeni stok kartı</button>}
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!urunler ? <p>Yükleniyor…</p> : (
        <table className="liste">
          <thead><tr><th>Kod</th><th>Ürün</th><th>Grup</th><th>Birim</th><th style={sag}>Satış fiyatı</th><th style={sag}>Alış</th><th style={sag}>Kâr</th><th style={sag}>KDV</th><th style={sag}>Depolarda var</th><th style={sag}>Boş</th><th>Özellik</th></tr></thead>
          <tbody>{gorunen.map((u) => {
            const k = kar(u), st = stok[u.id], az = u.kritik_stok != null && (st?.dolu ?? 0) < u.kritik_stok
            return (
              <tr key={u.id} onClick={() => setDuzenle(u)} style={{ cursor: 'pointer', opacity: u.aktif ? 1 : 0.5 }}>
                <td>{u.kod}</td><td><b>{u.ad}</b></td><td>{grupAd(u.grup_id)}</td><td>{u.birim}</td>
                <td style={{ ...sag, fontWeight: 700 }}>{u.normal_fiyat != null ? tl(u.normal_fiyat) : '—'}</td>
                <td style={sag}>{u.alis_fiyati != null ? tl(u.alis_fiyati) : ''}</td>
                <td style={{ ...sag, color: k != null && k < 0 ? 'var(--kirmizi)' : undefined }}>{k != null ? `%${k}` : ''}</td>
                <td style={sag}>%{Number(u.kdv)}</td>
                <td style={{ ...sag, color: az ? 'var(--kirmizi)' : undefined, fontWeight: az ? 700 : undefined }}>{st ? st.dolu : u.bos_doner ? '' : 0}</td>
                <td style={sag}>{u.bos_doner && st ? st.bos : ''}</td>
                <td>{[u.bos_doner && 'Boş döner', !u.aktif && 'Pasif', az && 'Kritik stok'].filter(Boolean).join(' · ')}</td>
              </tr>
            )
          })}
          {!gorunen.length && <tr><td colSpan={11} className="soluk">Kayıt yok.</td></tr>}</tbody>
        </table>
      )}
      <small className="soluk">Satıra tıklayınca kart açılır. "Depolarda var/boş" son sayım ve hareketlere göre tüm depoların toplamıdır.</small>
      {duzenle && <StokKarti urun={duzenle === 'yeni' ? null : duzenle} gruplar={gruplar} yonetici={yonetici} kapat={() => setDuzenle(null)} bitti={() => { setDuzenle(null); yukle() }} />}
    </div>
  )
}

function StokKarti({ urun, gruplar, yonetici, kapat, bitti }: { urun: Urun | null; gruplar: Grup[]; yonetici: boolean; kapat: () => void; bitti: () => void }) {
  const [f, setF] = useState({
    kod: urun?.kod ?? '', ad: urun?.ad ?? '', grup_id: (urun ? urun.grup_id : gruplar[0]?.id ?? null) as number | null, birim: urun?.birim ?? 'Adet',
    normal_fiyat: urun?.normal_fiyat?.toString() ?? '', alis_fiyati: urun?.alis_fiyati?.toString() ?? '', kdv: String(urun?.kdv ?? 20),
    barkod: urun?.barkod ?? '', kritik_stok: urun?.kritik_stok?.toString() ?? '', aciklama: urun?.aciklama ?? '',
    sira: String(urun?.sira ?? 0), aktif: urun?.aktif ?? true, bos_doner: urun?.bos_doner ?? false,
  })
  const [gecmis, setGecmis] = useState<{ zaman: string; eski_fiyat: number | null; yeni_fiyat: number | null; eski_alis: number | null; yeni_alis: number | null }[]>([])
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  useEffect(() => {
    if (urun) sb.from('urun_fiyat_gecmis').select('zaman, eski_fiyat, yeni_fiyat, eski_alis, yeni_alis').eq('urun_id', urun.id).order('zaman', { ascending: false }).limit(10)
      .then(({ data }) => setGecmis(data ?? []))
  }, [urun])
  const yaz = (a: Partial<typeof f>) => setF((x) => ({ ...x, ...a }))
  const kaydet = async () => {
    setHata('')
    if (f.ad.trim().length < 2) { setHata('Ürün adını yazın.'); return }
    const fiyat = sayi(f.normal_fiyat), alis = sayi(f.alis_fiyati), kdv = sayi(f.kdv), kritik = sayi(f.kritik_stok)
    if (fiyat == null || fiyat < 0) { setHata('Satış fiyatını yazın.'); return }
    if (kdv == null || kdv < 0 || kdv > 100) { setHata('KDV oranı 0 ile 100 arasında olmalı.'); return }
    const kayit = {
      kod: f.kod.trim() || null, ad: f.ad.trim().toLocaleUpperCase('tr-TR'), grup_id: f.grup_id, birim: f.birim, normal_fiyat: fiyat, alis_fiyati: alis,
      kdv, barkod: f.barkod.trim() || null, kritik_stok: kritik == null ? null : Math.round(kritik), aciklama: f.aciklama.trim() || null,
      sira: Number(f.sira) || 0, aktif: f.aktif, bos_doner: f.bos_doner,
    }
    setBekle(true)
    const { error } = urun ? await sb.from('urun').update(kayit).eq('id', urun.id) : await sb.from('urun').insert(kayit)
    setBekle(false)
    if (error) { hataKaydet(error); setHata(/duplicate|unique/i.test(error.message) ? 'Bu kod ya da ad başka bir üründe var.' : hataMetni(error)) } else bitti()
  }
  const k = kar({ normal_fiyat: sayi(f.normal_fiyat), alis_fiyati: sayi(f.alis_fiyati) })
  const dis = !yonetici
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Stok kartı">
        <h2 style={{ fontSize: 18 }}>{urun ? 'Stok kartı' : 'Yeni stok kartı'}</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
          <label className="alan">Stok kodu<input className="giris-kutu" disabled={dis} value={f.kod} onChange={(e) => yaz({ kod: e.target.value })} /></label>
          <label className="alan">Ürün adı<input className="giris-kutu" disabled={dis} value={f.ad} onChange={(e) => yaz({ ad: e.target.value })} placeholder="Örn. 12 KG LPG ŞİŞMAN TÜP" /></label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8 }}>
          <label className="alan">Grup
            <select className="giris-kutu" disabled={dis} value={f.grup_id ?? ''} onChange={(e) => yaz({ grup_id: Number(e.target.value) || null })}>
              <option value="">Grupsuz</option>{gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
            </select>
          </label>
          <label className="alan">Birim
            <select className="giris-kutu" disabled={dis} value={f.birim} onChange={(e) => yaz({ birim: e.target.value })}>{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</select>
          </label>
          <label className="alan">Sıra<input className="giris-kutu" disabled={dis} inputMode="numeric" value={f.sira} onChange={(e) => yaz({ sira: e.target.value })} /></label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8, alignItems: 'end' }}>
          <label className="alan">Satış fiyatı (₺)<input className="giris-kutu" disabled={dis} inputMode="decimal" value={f.normal_fiyat} onChange={(e) => yaz({ normal_fiyat: e.target.value })} /></label>
          <label className="alan">Alış fiyatı (₺)<input className="giris-kutu" disabled={dis} inputMode="decimal" value={f.alis_fiyati} onChange={(e) => yaz({ alis_fiyati: e.target.value })} /></label>
          <label className="alan">KDV %<input className="giris-kutu" disabled={dis} inputMode="decimal" value={f.kdv} onChange={(e) => yaz({ kdv: e.target.value })} /></label>
          <div style={{ paddingBottom: 10 }}>{k != null && <span style={{ color: k < 0 ? 'var(--kirmizi)' : 'var(--yesil)', fontWeight: 700 }}>Kâr %{k}</span>}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label className="alan">Barkod<input className="giris-kutu" disabled={dis} value={f.barkod} onChange={(e) => yaz({ barkod: e.target.value })} /></label>
          <label className="alan">Kritik stok (dolu adet)<input className="giris-kutu" disabled={dis} inputMode="numeric" value={f.kritik_stok} onChange={(e) => yaz({ kritik_stok: e.target.value })} placeholder="Altına düşünce uyarı" /></label>
        </div>
        <label className="alan">Açıklama<input className="giris-kutu" disabled={dis} value={f.aciklama} onChange={(e) => yaz({ aciklama: e.target.value })} /></label>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" disabled={dis} checked={f.bos_doner} onChange={(e) => yaz({ bos_doner: e.target.checked })} />Boş döner (tüp, damacana: depoda dolu/boş takip edilir)</label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" disabled={dis} checked={f.aktif} onChange={(e) => yaz({ aktif: e.target.checked })} />Aktif (satışta görünür)</label>
        </div>
        {gecmis.length > 0 && (
          <details>
            <summary className="soluk">Fiyat geçmişi</summary>
            <table className="liste"><tbody>{gecmis.map((g, i) => (
              <tr key={i}><td>{tarih(g.zaman)} {saat(g.zaman)}</td>
                <td>{g.eski_fiyat != null || g.yeni_fiyat != null ? `Satış: ${g.eski_fiyat != null ? tl(g.eski_fiyat) : '—'} → ${g.yeni_fiyat != null ? tl(g.yeni_fiyat) : '—'}` : ''}</td>
                <td>{g.eski_alis !== g.yeni_alis ? `Alış: ${g.eski_alis != null ? tl(g.eski_alis) : '—'} → ${g.yeni_alis != null ? tl(g.yeni_alis) : '—'}` : ''}</td></tr>
            ))}</tbody></table>
          </details>
        )}
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>{dis ? 'Kapat' : 'Vazgeç'}</button>
          {!dis && <button className="dugme ana" disabled={bekle} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : 'Kaydet'}</button>}
        </div>
      </div>
    </div>
  )
}

// ---------- Ürün grupları (MAVA Stok Grubu) ----------
type GrupTam = Grup & { kod: string | null; islem_sira: number | null; tur: string; sg_turu: string | null; alis_hesap: string | null; satis_hesap: string | null; sarf_hesap: string | null }
function UrunGruplari({ yonetici }: { yonetici: boolean }) {
  const { urunler } = useTemel()
  const [gruplar, setGruplar] = useState<GrupTam[]>([])
  const [yeni, setYeni] = useState({ kod: '', ad: '' })
  const [q, setQ] = useState('')
  const yukle = useCallback(() => { sb.from('urun_grubu').select('*').order('ad').then(({ data }) => setGruplar((data ?? []) as GrupTam[])) }, [])
  useEffect(yukle, [yukle])
  const { mesaj, calis } = useKaydet(yukle)
  const alan = (g: GrupTam, k: keyof GrupTam, gen = 110, sayiMi = false) => (
    <input className="giris-kutu" style={{ padding: '4px 6px', width: gen }} disabled={!yonetici} defaultValue={(g[k] as string | number | null) ?? ''}
      onBlur={(e) => {
        const v = e.target.value.trim(), eski = g[k] == null ? '' : String(g[k])
        if (v === eski || (k === 'ad' && !v)) return
        calis(sb.from('urun_grubu').update({ [k]: v === '' ? null : sayiMi ? Number(v) || null : k === 'ad' ? v.toLocaleUpperCase('tr-TR') : v }).eq('id', g.id))
      }} />
  )
  const gorunen = gruplar.filter((g) => !q.trim() || `${g.kod ?? ''} ${g.ad} ${g.alis_hesap ?? ''} ${g.satis_hesap ?? ''}`.toLocaleLowerCase('tr-TR').includes(q.trim().toLocaleLowerCase('tr-TR')))
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input className="giris-kutu" style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kod, ad ya da hesap kodu ara" />
        <span className="soluk">{gruplar.length} grup</span>
      </div>
      {mesaj && <div className="uyari kirmizi">{mesaj}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table className="liste">
          <thead><tr><th>Grup kodu</th><th>Grup adı</th><th>İşlem sıra</th><th>Türü</th><th>SG türü</th><th>Alış hesap</th><th>Satış hesap</th><th>Sarf hesap</th><th>Sekme sırası</th><th style={{ textAlign: 'right' }}>Ürün</th>{yonetici && <th />}</tr></thead>
          <tbody>{gorunen.map((g) => (
            <tr key={g.id}>
              <td>{alan(g, 'kod', 90)}</td>
              <td>{alan(g, 'ad', 230)}</td>
              <td>{alan(g, 'islem_sira', 60, true)}</td>
              <td>{g.tur}</td>
              <td><select className="giris-kutu" style={{ padding: '4px 6px', width: 80 }} disabled={!yonetici} value={g.sg_turu ?? ''} onChange={(e) => calis(sb.from('urun_grubu').update({ sg_turu: e.target.value || null }).eq('id', g.id))}>
                <option value="">—</option><option value="TÜP">TÜP</option><option value="SU">SU</option>
              </select></td>
              <td>{alan(g, 'alis_hesap', 100)}</td>
              <td>{alan(g, 'satis_hesap', 100)}</td>
              <td>{alan(g, 'sarf_hesap', 100)}</td>
              <td>{alan(g, 'sira', 60, true)}</td>
              <td style={{ textAlign: 'right' }}>{(urunler ?? []).filter((u) => u.grup_id === g.id).length}</td>
              {yonetici && <td><button className="dugme" onClick={() => confirm(`"${g.ad}" grubu silinsin mi?`) && calis(sb.from('urun_grubu').delete().eq('id', g.id))}>Sil</button></td>}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {yonetici && (
        <div style={{ display: 'flex', gap: 8, maxWidth: 560 }}>
          <input className="giris-kutu" style={{ maxWidth: 120 }} value={yeni.kod} onChange={(e) => setYeni({ ...yeni, kod: e.target.value })} placeholder="Grup kodu" />
          <input className="giris-kutu" value={yeni.ad} onChange={(e) => setYeni({ ...yeni, ad: e.target.value })} placeholder="Yeni grup adı" />
          <button className="dugme ana" disabled={!yeni.ad.trim()} onClick={() => { calis(sb.from('urun_grubu').insert({ kod: yeni.kod.trim() || null, ad: yeni.ad.trim().toLocaleUpperCase('tr-TR'), sira: Math.max(0, ...gruplar.map((g) => g.sira)) + 1 })); setYeni({ kod: '', ad: '' }) }}>Yeni stok grubu</button>
        </div>
      )}
      <small className="soluk">Değeri değiştirip kutudan çıkınca kaydedilir. SG türü (TÜP / SU) raporlarda tüp ve su adetlerini ayırır. Sekme sırası, Sipariş Al'daki ürün sekmelerinin sırasıdır. Hesap kodları muhasebe bağlantısı için saklanır.</small>
    </div>
  )
}

// ---------- Grup fiyatları ----------
function GrupFiyatlari({ yonetici }: { yonetici: boolean }) {
  const { urunler, gruplar } = useTemel()
  const [mgruplar, setMgruplar] = useState<MGrup[]>([])
  const [fiyatlar, setFiyatlar] = useState<GFiyat[]>([])
  const [mesaj, setMesaj] = useState('')
  const yukle = useCallback(() => {
    sb.from('musteri_grubu').select('id, ad').order('id').then(({ data }) => setMgruplar(data ?? []))
    sb.from('grup_fiyat').select('grup_id, urun_id, fiyat').then(({ data }) => setFiyatlar((data ?? []) as GFiyat[]))
  }, [])
  useEffect(yukle, [yukle])
  const kaydet = async (grup_id: number, urun_id: number, deger: string) => {
    const eski = fiyatlar.find((f) => f.grup_id === grup_id && f.urun_id === urun_id)?.fiyat
    const n = sayi(deger)
    if (n === (eski != null ? Number(eski) : null)) return
    const { error } = n == null
      ? await sb.from('grup_fiyat').delete().eq('grup_id', grup_id).eq('urun_id', urun_id)
      : await sb.from('grup_fiyat').upsert({ grup_id, urun_id, fiyat: n, guncellendi: new Date().toISOString() })
    if (error) { hataKaydet(error); setMesaj(hataMetni(error)) } else { setMesaj('Kaydedildi.'); yukle() }
  }
  const aktif = (urunler ?? []).filter((u) => u.aktif)
  const grupAd = (id: number | null) => gruplar.find((g) => g.id === id)?.ad ?? ''
  return (
    <div className="kart">
      <p className="soluk" style={{ margin: 0 }}>Boş kutu = o müşteri grubu normal fiyattan alır. Fiyatı yazıp kutudan çıkınca kaydedilir; silip çıkınca grup fiyatı kalkar.</p>
      {mesaj && <div className={`uyari ${mesaj === 'Kaydedildi.' ? 'yesil' : 'kirmizi'}`}>{mesaj}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table className="liste">
          <thead><tr><th>Ürün</th><th style={{ textAlign: 'right' }}>Normal</th>{mgruplar.filter((g) => g.ad !== 'NORMAL').map((g) => <th key={g.id} style={{ textAlign: 'right' }}>{g.ad}</th>)}</tr></thead>
          <tbody>{aktif.map((u, i) => [
            i === 0 || aktif[i - 1].grup_id !== u.grup_id ? <tr key={`g${u.id}`}><td colSpan={mgruplar.length + 1} style={{ background: '#EEF2F7', fontWeight: 700 }}>{grupAd(u.grup_id)}</td></tr> : null,
            <tr key={u.id}>
              <td>{u.ad}</td><td style={{ textAlign: 'right' }}>{u.normal_fiyat != null ? tl(u.normal_fiyat) : ''}</td>
              {mgruplar.filter((g) => g.ad !== 'NORMAL').map((g) => {
                const f = fiyatlar.find((x) => x.grup_id === g.id && x.urun_id === u.id)
                return <td key={g.id}><input key={`${g.id}-${u.id}-${f?.fiyat ?? ''}`} className="giris-kutu" style={{ padding: '4px 6px', width: 90, textAlign: 'right', fontWeight: f ? 700 : undefined }}
                  disabled={!yonetici} inputMode="decimal" defaultValue={f ? String(f.fiyat) : ''} onBlur={(e) => kaydet(g.id, u.id, e.target.value)} /></td>
              })}
            </tr>,
          ])}</tbody>
        </table>
      </div>
    </div>
  )
}

// ---------- Ortak: ad (+ aktif) listesi ----------
type Basit = { id: number; ad: string; aktif?: boolean }
function useKaydet(yukle: () => void) {
  const [mesaj, setMesaj] = useState('')
  const calis = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p
    if (error) { hataKaydet(error); setMesaj(/foreign key|violates/i.test(error.message) ? 'Bu kayıt başka kayıtlarda kullanılıyor; silmek yerine pasife alın.' : hataMetni(error)) }
    else { setMesaj(''); yukle() }
  }
  return { mesaj, calis }
}

function BasitListe({ tablo, baslik, yonetici, aktifVar, aciklama }: { tablo: string; baslik: string; yonetici: boolean; aktifVar: boolean; aciklama?: string }) {
  const [liste, setListe] = useState<Basit[]>([])
  const [yeni, setYeni] = useState('')
  const yukle = useCallback(() => { sb.from(tablo).select(aktifVar ? 'id, ad, aktif' : 'id, ad').order('id').then(({ data }) => setListe((data ?? []) as unknown as Basit[])) }, [tablo, aktifVar])
  useEffect(yukle, [yukle])
  const { mesaj, calis } = useKaydet(yukle)
  return (
    <div className="kart" style={{ maxWidth: 560 }}>
      <h2 style={{ fontSize: 16, margin: 0 }}>{baslik}</h2>
      {mesaj && <div className="uyari kirmizi">{mesaj}</div>}
      <table className="liste"><tbody>{liste.map((x) => (
        <tr key={x.id} style={{ opacity: x.aktif === false ? 0.55 : 1 }}>
          <td><input className="giris-kutu" style={{ padding: '4px 6px' }} disabled={!yonetici} defaultValue={x.ad} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== x.ad && calis(sb.from(tablo).update({ ad: e.target.value.trim() }).eq('id', x.id))} /></td>
          {aktifVar && <td style={{ width: 90 }}><label style={{ display: 'flex', gap: 4 }}><input type="checkbox" disabled={!yonetici} checked={!!x.aktif} onChange={(e) => calis(sb.from(tablo).update({ aktif: e.target.checked }).eq('id', x.id))} />Aktif</label></td>}
          {yonetici && <td style={{ width: 60 }}><button className="dugme" onClick={() => confirm(`"${x.ad}" silinsin mi?`) && calis(sb.from(tablo).delete().eq('id', x.id))}>Sil</button></td>}
        </tr>
      ))}</tbody></table>
      {yonetici && <div style={{ display: 'flex', gap: 8 }}>
        <input className="giris-kutu" value={yeni} onChange={(e) => setYeni(e.target.value)} placeholder="Yeni ekle" />
        <button className="dugme ana" disabled={!yeni.trim()} onClick={() => { calis(sb.from(tablo).insert({ ad: yeni.trim() })); setYeni('') }}>Ekle</button>
      </div>}
      {aciklama && <small className="soluk">{aciklama}</small>}
    </div>
  )
}

// ---------- Plasiyer ve depolar ----------
type Pl = { id: number; ad: string; depo_id: number | null; telefon: string | null; aktif: boolean; tur: string; hesap_verir: boolean; talep_verir: boolean }
type Dp = { id: number; ad: string; ana_depo: boolean; tur: string; aktif: boolean }
const PL_TUR: Record<string, string> = { plasiyer: 'Plasiyer', tahsilatci: 'Tahsilatçı', arac: 'Araç' }
const DP_TUR: Record<string, string> = { plasiyer: 'Plasiyer deposu', ana: 'Ana depo', arac: 'Araç' }

function Plasiyerler({ yonetici }: { yonetici: boolean }) {
  const [pl, setPl] = useState<Pl[]>([])
  const [dp, setDp] = useState<Dp[]>([])
  const [yeniPl, setYeniPl] = useState('')
  const [yeniDp, setYeniDp] = useState('')
  const yukle = useCallback(() => {
    sb.from('plasiyer').select('*').order('id').then(({ data }) => setPl((data ?? []) as Pl[]))
    sb.from('depo').select('*').order('id').then(({ data }) => setDp((data ?? []) as Dp[]))
  }, [])
  useEffect(yukle, [yukle])
  const { mesaj, calis } = useKaydet(yukle)
  const d = !yonetici
  const kucuk = { padding: '4px 6px' }
  return (
    <>
      {mesaj && <div className="uyari kirmizi">{mesaj}</div>}
      <div className="kart">
        <h2 style={{ fontSize: 16, margin: 0 }}>Plasiyerler</h2>
        <table className="liste">
          <thead><tr><th>Ad</th><th>Tür</th><th>Telefon</th><th>Hesap verir</th><th>Talep fişi açar</th><th>Aktif</th></tr></thead>
          <tbody>{pl.map((p) => (
            <tr key={p.id} style={{ opacity: p.aktif ? 1 : 0.55 }}>
              <td><input className="giris-kutu" style={kucuk} disabled={d} defaultValue={p.ad} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.ad && calis(sb.from('plasiyer').update({ ad: e.target.value.trim() }).eq('id', p.id))} /></td>
              <td><select className="giris-kutu" style={kucuk} disabled={d} value={p.tur} onChange={(e) => calis(sb.from('plasiyer').update({ tur: e.target.value }).eq('id', p.id))}>{Object.entries(PL_TUR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
              <td><input className="giris-kutu" style={kucuk} disabled={d} inputMode="tel" defaultValue={p.telefon ?? ''} onBlur={(e) => e.target.value.trim() !== (p.telefon ?? '') && calis(sb.from('plasiyer').update({ telefon: e.target.value.trim() || null }).eq('id', p.id))} /></td>
              <td><input type="checkbox" disabled={d} checked={p.hesap_verir} onChange={(e) => calis(sb.from('plasiyer').update({ hesap_verir: e.target.checked }).eq('id', p.id))} /></td>
              <td><input type="checkbox" disabled={d} checked={p.talep_verir} onChange={(e) => calis(sb.from('plasiyer').update({ talep_verir: e.target.checked }).eq('id', p.id))} /></td>
              <td><input type="checkbox" disabled={d} checked={p.aktif} onChange={(e) => calis(sb.from('plasiyer').update({ aktif: e.target.checked }).eq('id', p.id))} /></td>
            </tr>
          ))}</tbody>
        </table>
        {yonetici && <div style={{ display: 'flex', gap: 8, maxWidth: 460 }}>
          <input className="giris-kutu" value={yeniPl} onChange={(e) => setYeniPl(e.target.value)} placeholder="Yeni plasiyer adı" />
          <button className="dugme ana" disabled={!yeniPl.trim()} onClick={async () => {
            const ad = yeniPl.trim(); setYeniPl('')
            const { data, error } = await sb.from('plasiyer').insert({ ad }).select('id').single()
            if (error) { calis(Promise.resolve({ error })); return }
            calis(depoAc(ad, data.id))
          }}>Ekle</button>
        </div>}
        <small className="soluk">Yeni plasiyer eklenince adına bir depo da açılır. Ayrılan plasiyeri silmeyin, pasife alın; eski kayıtları korunur. Hangi semte kimin gittiği 'Semt – kullanıcı' sekmesinden seçilir.</small>
      </div>
      <div className="kart">
        <h2 style={{ fontSize: 16, margin: 0 }}>Depolar</h2>
        <table className="liste">
          <thead><tr><th>Ad</th><th>Tür</th><th>Kullananlar</th><th>Aktif</th></tr></thead>
          <tbody>{dp.map((x) => (
            <tr key={x.id} style={{ opacity: x.aktif ? 1 : 0.55 }}>
              <td><input className="giris-kutu" style={kucuk} disabled={d} defaultValue={x.ad} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== x.ad && calis(sb.from('depo').update({ ad: e.target.value.trim() }).eq('id', x.id))} /></td>
              <td><select className="giris-kutu" style={kucuk} disabled={d} value={x.tur} onChange={(e) => calis(sb.from('depo').update({ tur: e.target.value, ana_depo: e.target.value !== 'plasiyer' }).eq('id', x.id))}>{Object.entries(DP_TUR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
              <td>{pl.filter((p) => p.depo_id === x.id && p.aktif).map((p) => p.ad).join(', ') || <span className="soluk">—</span>}</td>
              <td><input type="checkbox" disabled={d} checked={x.aktif} onChange={(e) => calis(sb.from('depo').update({ aktif: e.target.checked }).eq('id', x.id))} /></td>
            </tr>
          ))}</tbody>
        </table>
        {yonetici && <div style={{ display: 'flex', gap: 8, maxWidth: 460 }}>
          <input className="giris-kutu" value={yeniDp} onChange={(e) => setYeniDp(e.target.value)} placeholder="Yeni depo / araç (örn. plaka)" />
          <button className="dugme ana" disabled={!yeniDp.trim()} onClick={() => { calis(sb.from('depo').insert({ ad: yeniDp.trim().toLocaleUpperCase('tr-TR'), tur: 'arac', ana_depo: true })); setYeniDp('') }}>Ekle</button>
        </div>}
      </div>
    </>
  )
}

// ---------- Semt – kullanıcı (MAVA: Semt Kullanıcı Tanımlama) ----------
const depoAc = async (ad: string, plasiyer: number) => { // yeni kullanıcı adına depo açar
  const { data, error } = await sb.from('depo').insert({ ad: ad.toLocaleUpperCase('tr-TR'), tur: 'plasiyer' }).select('id').single()
  if (error) return { error }
  return await sb.from('plasiyer').update({ depo_id: data.id }).eq('id', plasiyer)
}

function SemtKullanici({ yonetici }: { yonetici: boolean }) {
  const [semtler, setSemtler] = useState<{ id: number; ad: string; plasiyer_id: number | null }[]>([])
  const [pl, setPl] = useState<Pl[]>([])
  const yukle = useCallback(() => {
    sb.from('semt').select('id, ad, plasiyer_id').order('ad').then(({ data }) => setSemtler(data ?? []))
    sb.from('plasiyer').select('*').neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPl((data ?? []) as Pl[]))
  }, [])
  useEffect(yukle, [yukle])
  const { mesaj, calis } = useKaydet(yukle)
  return (
    <>
      {mesaj && <div className="uyari kirmizi">{mesaj}</div>}
      <div className="kart" style={{ maxWidth: 640 }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>Semte kim gidiyor?</h2>
        <table className="liste">
          <thead><tr><th>Semt</th><th>Kullanıcı</th></tr></thead>
          <tbody>{semtler.map((x) => (
            <tr key={x.id} style={!pl.find((y) => y.id === x.plasiyer_id)?.aktif ? { background: '#FFF7ED' } : undefined}>
              <td><b>{x.ad}</b></td>
              <td><select className="giris-kutu" style={{ padding: '4px 6px' }} aria-label={`${x.ad} kullanıcısı`} disabled={!yonetici} value={x.plasiyer_id ?? ''} onChange={(e) => calis(sb.from('semt').update({ plasiyer_id: Number(e.target.value) || null }).eq('id', x.id))}>
                <option value="">Boş</option>{pl.filter((y) => y.aktif || y.id === x.plasiyer_id).map((y) => <option key={y.id} value={y.id}>{y.ad}{y.aktif ? '' : ' (pasif)'}</option>)}
              </select></td>
            </tr>
          ))}</tbody>
        </table>
        <small className="soluk">Sipariş alırken adresin semtine göre bu kullanıcı kendiliğinden gelir. "Boş" seçilen semtte (turuncu satır) kimse gelmez, siparişi alan kişi seçer. Değişiklik sonraki siparişlerde geçerlidir. Semtin borçluları da bu kullanıcının listesinde görünür.</small>
        <small className="soluk">Kullanıcının deposu buradan bağımsızdır; Kuruluş → Kullanıcılar sayfasından seçilir.</small>
      </div>
    </>
  )
}

// Kullanıcılar sayfasında: her plasiyerin deposu. Semtten bağımsızdır, aynı depo birden çok kişide olabilir.
function DepoSecimi() {
  const [pl, setPl] = useState<Pl[]>([])
  const [dp, setDp] = useState<Dp[]>([])
  const yukle = useCallback(() => {
    sb.from('plasiyer').select('*').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPl((data ?? []) as Pl[]))
    sb.from('depo').select('*').order('ad').then(({ data }) => setDp((data ?? []) as Dp[]))
  }, [])
  useEffect(yukle, [yukle])
  const { mesaj, calis } = useKaydet(yukle)
  return (
    <div className="kart" style={{ maxWidth: 640 }}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Kullanıcının deposu</h2>
      {mesaj && <div className="uyari kirmizi">{mesaj}</div>}
      <table className="liste">
        <thead><tr><th>Kullanıcı</th><th>Depo</th></tr></thead>
        <tbody>{pl.map((p) => (
          <tr key={p.id} style={!p.depo_id ? { background: '#FFF7ED' } : undefined}>
            <td><b>{p.ad}</b></td>
            <td><select className="giris-kutu" style={{ padding: '4px 6px' }} aria-label={`${p.ad} deposu`} value={p.depo_id ?? ''} onChange={(e) => calis(sb.from('plasiyer').update({ depo_id: Number(e.target.value) || null }).eq('id', p.id))}>
              <option value="">Depo seçilmedi</option>{dp.filter((y) => y.aktif || y.id === p.depo_id).map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}
            </select></td>
          </tr>
        ))}</tbody>
      </table>
      <small className="soluk">Aynı depoyu birden fazla kişi kullanabilir. Deposu seçilmeyenin (turuncu) teslim ettiği ürün Ana Depo'dan düşer. Tek bir siparişte başka depo için Sipariş Al'daki DEPO kutusunu kullanın.</small>
    </div>
  )
}

// ---------- Personel ve kullanıcılar ----------
type Kisi = { user_id: string; ad: string; rol: string; plasiyer_id: number | null; aktif: boolean; kullanici: string; son_giris: string | null }
const ROL: Record<string, string> = { yonetici: 'Yönetici (her şey)', personel: 'Personel (sipariş, kasa)', plasiyer: 'Plasiyer (sadece telefon)' }
async function personelIslem(b: Record<string, unknown>) {
  const { data, error } = await sb.functions.invoke('personel-yonet', { body: b })
  if (error) {
    let m = error.message
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.hata) m = j.hata } catch { /* */ }
    throw new Error(m)
  }
  if (data?.hata) throw new Error(data.hata)
  return data
}

const sadeAd = (ad: string) => (ad.trim().split(/\s+/)[0] ?? '').toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[h] ?? h)
// Kullanıcısı olmayan plasiyerler hazır listelenir; yönetici şifreleri yazar, hepsi birden oluşur
function TopluKullanici({ pl, alinmis, bitti }: { pl: Pl[]; alinmis: string[]; bitti: (t: 'yesil' | 'kirmizi', m: string) => void }) {
  const [adlar, setAdlar] = useState<Record<number, string>>({})
  const [sifreler, setSifreler] = useState<Record<number, string>>({})
  const [mesgul, setMesgul] = useState(false)
  const adi = (p: Pl) => adlar[p.id] ?? sadeAd(p.ad)
  const dolu = pl.filter((p) => sifreler[p.id])
  if (!pl.length) return null
  const olustur = async () => {
    const kisa = dolu.filter((p) => sifreler[p.id].length < 6)
    if (kisa.length) return bitti('kirmizi', `Şifre en az 6 karakter olmalı: ${kisa.map((p) => p.ad).join(', ')}`)
    const ayni = dolu.filter((p, i) => alinmis.includes(adi(p)) || dolu.findIndex((x) => adi(x) === adi(p)) !== i)
    if (ayni.length) return bitti('kirmizi', `Bu kullanıcı adı başkasında var: ${ayni.map(adi).join(', ')}`)
    setMesgul(true)
    const oldu: string[] = [], olmadi: string[] = []
    for (const p of dolu) {
      try { await personelIslem({ islem: 'ekle', ad: p.ad, kullanici: adi(p), sifre: sifreler[p.id], rol: 'plasiyer', plasiyer_id: p.id }); oldu.push(adi(p)) } catch (e) { olmadi.push(`${p.ad}: ${hataMetni(e)}`) }
    }
    setSifreler({}); setMesgul(false)
    bitti(olmadi.length ? 'kirmizi' : 'yesil', [oldu.length ? `Oluşturuldu: ${oldu.join(', ')}.` : '', olmadi.length ? `Olmadı: ${olmadi.join(' · ')}` : ''].filter(Boolean).join(' '))
  }
  return (
    <div className="kart" style={{ maxWidth: 760, borderLeft: '5px solid #F0AD4E' }}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Kullanıcısı olmayan plasiyerler ({pl.length})</h2>
      <small className="soluk">Şifreleri yazıp "Kullanıcıları oluştur"a basın. Hepsi "Plasiyer (sadece telefon)" yetkisiyle açılır. Boş bıraktığınız atlanır.</small>
      <table className="liste">
        <thead><tr><th>Ad soyad</th><th>Kullanıcı adı</th><th>Şifre (en az 6 karakter)</th></tr></thead>
        <tbody>{pl.map((p) => (
          <tr key={p.id}><td><b>{p.ad}</b></td>
            <td><input className="giris-kutu" style={{ padding: '4px 8px' }} aria-label={`${p.ad} kullanıcı adı`} value={adi(p)} onChange={(e) => setAdlar({ ...adlar, [p.id]: sadeKullanici(e.target.value) })} /></td>
            <td><input className="giris-kutu" style={{ padding: '4px 8px' }} autoComplete="off" aria-label={`${p.ad} şifre`} value={sifreler[p.id] ?? ''} onChange={(e) => setSifreler({ ...sifreler, [p.id]: e.target.value })} /></td></tr>
        ))}</tbody>
      </table>
      <button className="dugme ana" style={{ alignSelf: 'flex-start' }} disabled={!dolu.length || mesgul} onClick={olustur}>{mesgul ? 'Oluşturuluyor…' : `Kullanıcıları oluştur${dolu.length ? ` (${dolu.length})` : ''}`}</button>
    </div>
  )
}
const sadeKullanici = (v: string) => v.toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[h] ?? h).replace(/[^a-z0-9._-]/g, '')

// Plasiyer yetkisiyle açılan kişinin plasiyer kaydı da kendiliğinden açılır; adı listede varsa o kayda bağlanır
function YeniKullanici({ pl, liste, bitti }: { pl: Pl[]; liste: Kisi[]; bitti: (t: 'yesil' | 'kirmizi', m: string) => void }) {
  const BOS = { ad: '', kullanici: '', sifre: '', rol: 'plasiyer', depo: '' as number | '' | 'sonra' }
  const [y, setY] = useState(BOS)
  const [elle, setElle] = useState(false) // kullanıcı adını kendisi yazdı
  const [depolar, setDepolar] = useState<Dp[]>([])
  const [hata, setHata] = useState('')
  const [mesgul, setMesgul] = useState(false)
  useEffect(() => { sb.from('depo').select('*').eq('aktif', true).neq('tur', 'arac').order('ad').then(({ data }) => setDepolar((data ?? []) as Dp[])) }, [])
  const sade = (v: string) => v.trim().replace(/\s+/g, ' ').toLocaleUpperCase('tr-TR')
  const ad = y.ad.trim().replace(/\s+/g, ' ')
  const bos = pl.filter((p) => !liste.some((k) => k.plasiyer_id === p.id)) // girişi olmayan plasiyerler
  const ayni = pl.find((p) => sade(p.ad) === sade(ad))
  const benzer = y.rol === 'plasiyer' && !ayni && ad.length > 2 ? bos.find((p) => sade(p.ad).split(' ')[0] === sade(ad).split(' ')[0]) : undefined
  const adYaz = (v: string) => { setHata(''); const p = pl.find((x) => sade(x.ad) === sade(v)); setY((o) => ({ ...o, ad: v, kullanici: elle ? o.kullanici : v.trim() ? sadeAd(v) : '', depo: p?.depo_id ?? o.depo })) }
  const olustur = async () => {
    setHata('')
    if (ad.length < 2) return setHata('Ad soyad yazın.')
    if (y.kullanici.length < 2) return setHata('Kullanıcı adı yazın.')
    if (liste.some((k) => k.kullanici === y.kullanici)) return setHata(`"${y.kullanici}" kullanıcı adı başkasında var, değiştirin.`)
    if (y.sifre.length < 6) return setHata('Şifre en az 6 karakter olmalı.')
    const plasiyer = y.rol === 'plasiyer'
    if (plasiyer && !y.depo) return setHata('Deposunu seçin ya da "Daha sonra belirleyeceğim" deyin.')
    if (plasiyer && ayni && !bos.includes(ayni)) return setHata(`${ayni.ad} için zaten kullanıcı var.`)
    const depo = typeof y.depo === 'number' ? y.depo : null
    setMesgul(true)
    let id = plasiyer ? ayni?.id ?? null : null, yeniAcildi = false
    try {
      if (plasiyer && !id) {
        const { data, error } = await sb.from('plasiyer').insert({ ad, depo_id: depo }).select('id').single()
        if (error) throw error
        id = data.id; yeniAcildi = true
      }
      await personelIslem({ islem: 'ekle', ad, kullanici: y.kullanici, sifre: y.sifre, rol: y.rol, plasiyer_id: id })
      if (ayni && plasiyer && depo && ayni.depo_id !== depo) { const { error } = await sb.from('plasiyer').update({ depo_id: depo }).eq('id', ayni.id); if (error) throw error }
      setY(BOS); setElle(false)
      bitti('yesil', `${ad} eklendi. Giriş adı: ${y.kullanici}${plasiyer && !depo && !ayni?.depo_id ? `. Deposunu "Kullanıcının deposu" bölümünden seçebilirsiniz.` : ''}`)
    } catch (e) {
      if (yeniAcildi) await sb.from('plasiyer').delete().eq('id', id!) // kullanıcı açılamadıysa yarım kayıt kalmasın
      setHata(hataMetni(e))
    }
    setMesgul(false)
  }
  return (
    <div className="kart" style={{ maxWidth: 640 }}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Yeni kullanıcı</h2>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label className="alan">Ad soyad<input className="giris-kutu" value={y.ad} onChange={(e) => adYaz(e.target.value)} /></label>
        <label className="alan">Kullanıcı adı (girişte yazılacak)<input className="giris-kutu" value={y.kullanici} onChange={(e) => { setElle(true); setY({ ...y, kullanici: sadeKullanici(e.target.value) }) }} placeholder="örn. hasan" /></label>
        <label className="alan">Şifre<input className="giris-kutu" type="text" autoComplete="off" value={y.sifre} onChange={(e) => setY({ ...y, sifre: e.target.value })} placeholder="en az 6 karakter" /></label>
        <label className="alan">Yetki<select className="giris-kutu" value={y.rol} onChange={(e) => setY({ ...y, rol: e.target.value })}>{Object.entries(ROL).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>
        {y.rol === 'plasiyer' && <label className="alan">Deposu<select className="giris-kutu" value={y.depo} onChange={(e) => { setHata(''); setY({ ...y, depo: e.target.value === 'sonra' ? 'sonra' : Number(e.target.value) || '' }) }}><option value="">Seçin</option><option value="sonra">Daha sonra belirleyeceğim</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>}
      </div>
      {y.rol === 'plasiyer' && y.depo === 'sonra' && <small className="soluk">Depo seçilene kadar bu kişinin teslim ettiği ürünler Ana Depo'dan düşer.</small>}
      {benzer && <div className="uyari">Plasiyer listesinde <b>{benzer.ad}</b> var ve girişi yok. Aynı kişiyse <button className="dugme" style={{ padding: '3px 10px' }} onClick={() => adYaz(benzer.ad)}>{benzer.ad} olarak aç</button> Değilse devam edin.</div>}
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <button className="dugme ana" style={{ alignSelf: 'flex-start' }} disabled={mesgul} onClick={olustur}>{mesgul ? 'Oluşturuluyor…' : 'Kullanıcıyı oluştur'}</button>
    </div>
  )
}

function Personeller() {
  const [liste, setListe] = useState<Kisi[] | null>(null)
  const [pl, setPl] = useState<Pl[]>([])
  const [mesaj, setMesaj] = useState<{ t: 'yesil' | 'kirmizi'; m: string } | null>(null)
  const yukle = useCallback(() => {
    personelIslem({ islem: 'liste' }).then((d) => setListe(d as Kisi[]), (e) => { setMesaj({ t: 'kirmizi', m: hataMetni(e) }); setListe([]) })
    sb.from('plasiyer').select('*').eq('aktif', true).order('ad').then(({ data }) => setPl((data ?? []) as Pl[]))
  }, [])
  useEffect(yukle, [yukle])
  const yap = async (b: Record<string, unknown>, basari: string) => {
    try { await personelIslem(b); setMesaj({ t: 'yesil', m: basari }); yukle(); return true } catch (e) { setMesaj({ t: 'kirmizi', m: hataMetni(e) }); return false }
  }
  const kucuk = { padding: '4px 6px' }
  return (
    <>
      {mesaj && <div className={`uyari ${mesaj.t}`} onClick={() => setMesaj(null)}>{mesaj.m}</div>}
      <div className="kart">
        <h2 style={{ fontSize: 16, margin: 0 }}>Kullanıcılar</h2>
        {!liste ? <p>Yükleniyor…</p> : (
          <table className="liste">
            <thead><tr><th>Ad</th><th>Kullanıcı adı</th><th>Yetki</th><th>Plasiyer</th><th>Son giriş</th><th>Aktif</th><th /></tr></thead>
            <tbody>{liste.map((k) => (
              <tr key={k.user_id} style={{ opacity: k.aktif ? 1 : 0.55 }}>
                <td><input className="giris-kutu" style={kucuk} defaultValue={k.ad} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== k.ad && yap({ islem: 'guncelle', user_id: k.user_id, ad: e.target.value.trim() }, 'Kaydedildi.')} /></td>
                <td><b>{k.kullanici}</b></td>
                <td><select className="giris-kutu" style={kucuk} value={k.rol} onChange={(e) => yap({ islem: 'guncelle', user_id: k.user_id, rol: e.target.value }, 'Yetki değişti.')}>{Object.entries(ROL).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></td>
                <td><select className="giris-kutu" style={kucuk} value={k.plasiyer_id ?? ''} onChange={(e) => yap({ islem: 'guncelle', user_id: k.user_id, plasiyer_id: Number(e.target.value) || null }, 'Kaydedildi.')}><option value="">—</option>{pl.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></td>
                <td className="soluk">{k.son_giris ? `${tarih(k.son_giris)} ${saat(k.son_giris)}` : 'hiç'}</td>
                <td><input type="checkbox" checked={k.aktif} onChange={(e) => (e.target.checked || confirm(`${k.ad} artık giriş yapamayacak. Emin misiniz?`)) && yap({ islem: 'guncelle', user_id: k.user_id, aktif: e.target.checked }, e.target.checked ? 'Kullanıcı açıldı.' : 'Kullanıcı kapatıldı, artık giriş yapamaz.')} /></td>
                <td><button className="dugme" onClick={() => { const y = prompt(`${k.ad} için yeni şifre (en az 6 karakter)`); if (y) yap({ islem: 'sifre', user_id: k.user_id, sifre: y }, `${k.ad} kullanıcısının şifresi değişti.`) }}>Şifre değiştir</button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <small className="soluk">Ayrılan kişiyi "Aktif" kutusunu kaldırarak kapatın; kayıtları silinmez, sadece giriş yapamaz. Plasiyer yetkisindeki kullanıcı sadece telefon ekranlarını ve kendi siparişlerini görür.</small>
      </div>
      <DepoSecimi key={pl.map((p) => `${p.id}-${p.depo_id}`).join()} />
      {liste && <TopluKullanici pl={pl.filter((p) => p.tur !== 'arac' && !liste.some((k) => k.plasiyer_id === p.id))} alinmis={liste.map((k) => k.kullanici)} bitti={(t, m) => { setMesaj({ t, m }); yukle() }} />}
      {liste && <YeniKullanici pl={pl} liste={liste} bitti={(t, m) => { setMesaj({ t, m }); yukle(); scrollTo({ top: 0, behavior: 'smooth' }) }} />}
    </>
  )
}
