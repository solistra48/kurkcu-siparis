import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl, tarih } from '../lib/format'
import StokAra from '../components/StokAra'

type Tedarikci = { id: number; ad: string }
type Urun = { id: number; kod: string | null; ad: string; kdv: number; alis_fiyati: number | null; bos_doner: boolean }
type Depo = { id: number; ad: string; tur: string }
type Fatura = { id: number; belge_no: string | null; tarih: string; toplam: number; kdv_toplam: number; durum: string; aciklama: string | null; bos_iade: boolean
  tedarikci: { ad: string } | null; depo: { ad: string } | null; satirlar: { sira: number; adet: number; birim_fiyat: number; kdv: number; urun: { ad: string } | null }[] }
type Satir = { urun_id: number | ''; adet: string; fiyat: string; kdv: string }

const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const gunEkle = (g: string, n: number) => new Date(Date.parse(g) + n * 864e5).toISOString().slice(0, 10)
const sayi = (v: string) => { const t = v.trim().replace(/\s|₺/g, ''); if (!t) return null; const d = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, ''); const n = Number(d); return Number.isFinite(n) ? n : null }
const sag = { textAlign: 'right' as const }

export default function AlisFaturalari({ yonetici }: { yonetici: boolean }) {
  const [bas, setBas] = useState(bugun().slice(0, 8) + '01')
  const [bit, setBit] = useState(bugun())
  const [ted, setTed] = useState<number | ''>('')
  const [tedarikciler, setTedarikciler] = useState<Tedarikci[]>([])
  const [liste, setListe] = useState<Fatura[] | null>(null)
  const [acik, setAcik] = useState<number | null>(null)
  const [yeni, setYeni] = useState(false)
  const [hata, setHata] = useState('')
  const tedYukle = useCallback(() => { sb.from('tedarikci').select('id, ad').eq('aktif', true).order('ad').then(({ data }) => setTedarikciler(data ?? [])) }, [])
  const yukle = useCallback(() => {
    let q = sb.from('alis_fatura').select('id, belge_no, tarih, toplam, kdv_toplam, durum, aciklama, bos_iade, tedarikci(ad), depo(ad), satirlar:alis_fatura_satir(sira, adet, birim_fiyat, kdv, urun(ad))')
      .gte('tarih', bas).lte('tarih', bit).order('tarih', { ascending: false }).order('id', { ascending: false })
    if (ted) q = q.eq('tedarikci_id', ted)
    q.then(({ data, error }) => { if (error) { hataKaydet(error); setHata(hataMetni(error)) } setListe((data ?? []) as unknown as Fatura[]) })
  }, [bas, bit, ted])
  useEffect(tedYukle, [tedYukle])
  useEffect(yukle, [yukle])
  const aktif = (liste ?? []).filter((f) => f.durum === 'aktif')
  const iptal = async (f: Fatura) => {
    if (!confirm(`${f.tedarikci?.ad} ${f.belge_no ?? ''} faturası iptal edilsin mi? Depoya girilen ürünler geri alınır.`)) return
    const { error } = await sb.rpc('alis_faturasi_iptal', { p_id: f.id })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else yukle()
  }
  return (
    <main className="sayfa" style={{ maxWidth: 1200, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h1 style={{ fontSize: 20, marginRight: 'auto' }}>Alış Faturaları</h1>
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
        <select className="giris-kutu" style={{ width: 'auto' }} value={ted} onChange={(e) => setTed(Number(e.target.value) || '')} aria-label="Tedarikçi">
          <option value="">Bütün tedarikçiler</option>{tedarikciler.map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}
        </select>
        <button className="dugme ana" onClick={() => setYeni(true)}>+ Yeni alış faturası</button>
      </div>
      {hata && <div className="uyari kirmizi" onClick={() => setHata('')}>{hata}</div>}
      <div className="kart">
        {!liste ? <p>Yükleniyor…</p> : (
          <table className="liste">
            <thead><tr><th>Tarih</th><th>Tedarikçi</th><th>Belge no</th><th>Depo</th><th style={sag}>Kalem</th><th style={sag}>KDV</th><th style={sag}>Toplam (KDV dahil)</th><th /></tr></thead>
            <tbody>
              {liste.map((f) => [
                <tr key={f.id} onClick={() => setAcik(acik === f.id ? null : f.id)} style={{ cursor: 'pointer', opacity: f.durum === 'iptal' ? 0.5 : 1 }}>
                  <td>{tarih(f.tarih)}</td><td><b>{f.tedarikci?.ad}</b></td><td>{f.belge_no}</td><td>{f.depo?.ad ?? <span className="soluk">stoğa girmedi</span>}</td>
                  <td style={sag}>{f.satirlar.length}</td><td style={sag}>{tl(f.kdv_toplam)}</td><td style={{ ...sag, fontWeight: 700 }}>{f.durum === 'iptal' ? 'İPTAL' : tl(f.toplam)}</td>
                  <td style={sag}>{acik === f.id ? '▲' : '▼'}</td>
                </tr>,
                acik === f.id ? (
                  <tr key={`d${f.id}`}><td colSpan={8} style={{ background: '#F8FAFC' }}>
                    <table className="liste">
                      <thead><tr><th>Ürün</th><th style={sag}>Adet</th><th style={sag}>Birim fiyat</th><th style={sag}>KDV %</th><th style={sag}>Tutar</th></tr></thead>
                      <tbody>{[...f.satirlar].sort((a, b) => a.sira - b.sira).map((s) => <tr key={s.sira}><td>{s.urun?.ad}</td><td style={sag}>{Number(s.adet)}</td><td style={sag}>{tl(s.birim_fiyat)}</td><td style={sag}>%{Number(s.kdv)}</td><td style={sag}>{tl(Number(s.adet) * Number(s.birim_fiyat))}</td></tr>)}</tbody>
                    </table>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                      <span className="soluk">{[f.aciklama, f.bos_iade && 'Dolu tüp karşılığı aynı adet boş tedarikçiye verildi'].filter(Boolean).join(' · ')}</span>
                      {yonetici && f.durum === 'aktif' && <button className="dugme" style={{ color: 'var(--kirmizi)' }} onClick={() => iptal(f)}>Faturayı iptal et</button>}
                    </div>
                  </td></tr>
                ) : null,
              ])}
              {!liste.length && <tr><td colSpan={8} className="soluk">Bu aralıkta alış faturası yok.</td></tr>}
              <tr style={{ background: '#1F3350', color: '#fff', fontWeight: 700 }}><td colSpan={5}>TOPLAM ({aktif.length} fatura)</td>
                <td style={sag}>{tl(aktif.reduce((t, f) => t + Number(f.kdv_toplam), 0))}</td><td style={sag}>{tl(aktif.reduce((t, f) => t + Number(f.toplam), 0))}</td><td /></tr>
            </tbody>
          </table>
        )}
      </div>
      {yeni && <YeniFatura tedarikciler={tedarikciler} yonetici={yonetici} tedYenile={tedYukle} kapat={() => setYeni(false)} bitti={() => { setYeni(false); yukle() }} />}
    </main>
  )
}

function YeniFatura({ tedarikciler, yonetici, tedYenile, kapat, bitti }: { tedarikciler: Tedarikci[]; yonetici: boolean; tedYenile: () => void; kapat: () => void; bitti: () => void }) {
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [depolar, setDepolar] = useState<Depo[]>([])
  const [ted, setTed] = useState<number | ''>('')
  const [belge, setBelge] = useState('')
  const [tar, setTar] = useState(bugun())
  const [depo, setDepo] = useState<number | ''>('')
  const [aciklama, setAciklama] = useState('')
  const [bosIade, setBosIade] = useState(true)
  const [satirlar, setSatirlar] = useState<Satir[]>([{ urun_id: '', adet: '', fiyat: '', kdv: '' }])
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  useEffect(() => {
    sb.from('urun').select('id, kod, ad, kdv, alis_fiyati, bos_doner').eq('aktif', true).order('ad').then(({ data }) => {
      // MAVA sırası: önce tüpler, sonra stok koduna göre
      const tup = (u: Urun) => (/TÜP$/.test(u.ad) ? 0 : 1)
      setUrunler(((data ?? []) as Urun[]).sort((a, b) => tup(a) - tup(b) || (a.kod ?? '~').localeCompare(b.kod ?? '~')))
    })
    sb.from('depo').select('id, ad, tur').eq('aktif', true).order('id').then(({ data }) => {
      const d = (data ?? []) as Depo[]; setDepolar(d); setDepo(d.find((x) => x.tur === 'ana')?.id ?? '')
    })
  }, [])
  // Enter: ürün → adet → fiyat → alt satırın ürünü
  const kutular = useRef<Record<string, HTMLInputElement | null>>({})
  const git = (k: string) => { const e = kutular.current[k]; e?.focus(); e?.select() }
  const enter = (k: string) => (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); git(k) } }
  const urun = (id: number | '') => urunler.find((u) => u.id === id)
  const yaz = (i: number, a: Partial<Satir>) => setSatirlar((l) => {
    const y = l.map((s, j) => (j === i ? { ...s, ...a } : s))
    if (a.urun_id) { const u = urun(a.urun_id), ayni = l[i].urun_id === a.urun_id; y[i] = { ...y[i], kdv: String(Number(u?.kdv ?? 20)), fiyat: (ayni && y[i].fiyat) || (u?.alis_fiyati != null ? String(u.alis_fiyati) : '') } }
    if (i === y.length - 1 && y[i].urun_id) y.push({ urun_id: '', adet: '', fiyat: '', kdv: '' })
    return y
  })
  const dolu = satirlar.filter((s) => s.urun_id && sayi(s.adet))
  const hesap = useMemo(() => dolu.reduce((t, s) => {
    const tutar = (sayi(s.adet) ?? 0) * (sayi(s.fiyat) ?? 0), oran = sayi(s.kdv) ?? 0
    return { toplam: t.toplam + tutar, kdv: t.kdv + tutar * oran / (100 + oran) }
  }, { toplam: 0, kdv: 0 }), [dolu])
  const tupVar = dolu.some((s) => urun(s.urun_id)?.bos_doner)
  const tedEkle = async () => {
    const ad = prompt('Yeni tedarikçinin adı'); if (!ad?.trim()) return
    const { data, error } = await sb.from('tedarikci').insert({ ad: ad.trim().toLocaleUpperCase('tr-TR') }).select('id').single()
    if (error) setHata(hataMetni(error)); else { tedYenile(); setTed(data.id) }
  }
  const kaydet = async () => {
    setHata('')
    if (!ted) { setHata('Tedarikçi seçin.'); return }
    if (!dolu.length) { setHata('En az bir ürün ve adet girin.'); return }
    const eksik = dolu.find((s) => sayi(s.fiyat) == null)
    if (eksik) { setHata(`${urun(eksik.urun_id)?.ad} için fiyat girin.`); return }
    setBekle(true)
    const { error } = await sb.rpc('alis_faturasi_kaydet', { p: {
      tedarikci_id: ted, belge_no: belge, tarih: tar, depo_id: depo || null, aciklama, bos_iade: tupVar && bosIade,
      satirlar: dolu.map((s) => ({ urun_id: s.urun_id, adet: sayi(s.adet), birim_fiyat: sayi(s.fiyat), kdv: sayi(s.kdv) })),
    } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={{ maxWidth: 900 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yeni alış faturası">
        <h2 style={{ fontSize: 18 }}>Yeni alış faturası</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8 }}>
          <label className="alan">Tedarikçi
            <div style={{ display: 'flex', gap: 6 }}>
              <select className="giris-kutu" value={ted} onChange={(e) => setTed(Number(e.target.value) || '')}><option value="">Seçin</option>{tedarikciler.map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}</select>
              {yonetici && <button className="dugme" title="Yeni tedarikçi" onClick={tedEkle}>+</button>}
            </div>
          </label>
          <label className="alan">Fatura / irsaliye no<input className="giris-kutu" value={belge} onChange={(e) => setBelge(e.target.value)} /></label>
          <label className="alan">Fatura tarihi<input type="date" className="giris-kutu" value={tar} min={gunEkle(bugun(), -60)} max={bugun()} onChange={(e) => setTar(e.target.value)} /></label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
          <label className="alan">Hangi depoya girecek?
            <select className="giris-kutu" value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')}>
              <option value="">Stoğa girme (sadece fiyat ve kayıt)</option>
              {(['ana', 'arac', 'plasiyer'] as const).map((t) => <optgroup key={t} label={t === 'ana' ? 'Ana depo' : t === 'arac' ? 'Araçlar' : 'Plasiyer depoları'}>{depolar.filter((d) => d.tur === t).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</optgroup>)}
            </select>
          </label>
          <label className="alan">Açıklama<input className="giris-kutu" value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder="Örn. plaka, şoför" /></label>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="liste">
            <thead><tr><th>Ürün</th><th style={{ ...sag, width: 80 }}>Adet</th><th style={{ ...sag, width: 120 }}>Birim fiyat (KDV dahil)</th><th style={{ ...sag, width: 70 }}>KDV %</th><th style={{ ...sag, width: 120 }}>Tutar</th><th style={{ width: 30 }} /></tr></thead>
            <tbody>{satirlar.map((s, i) => {
              const u = urun(s.urun_id), t = (sayi(s.adet) ?? 0) * (sayi(s.fiyat) ?? 0)
              return (
                <tr key={i}>
                  <td><StokAra urunler={urunler} secili={s.urun_id} sec={(id) => yaz(i, { urun_id: id })} kutuRef={(e) => { kutular.current[`u${i}`] = e }} sonra={() => git(`a${i}`)} />
                    {u?.alis_fiyati != null && <small className="soluk">son alış: {tl(u.alis_fiyati)}</small>}</td>
                  <td><input className="giris-kutu" style={{ padding: '5px 6px', textAlign: 'right' }} inputMode="decimal" aria-label="Adet" ref={(e) => { kutular.current[`a${i}`] = e }} onKeyDown={enter(`f${i}`)} value={s.adet} onChange={(e) => yaz(i, { adet: e.target.value })} /></td>
                  <td><input className="giris-kutu" style={{ padding: '5px 6px', textAlign: 'right' }} inputMode="decimal" aria-label="Birim fiyat" ref={(e) => { kutular.current[`f${i}`] = e }} onKeyDown={enter(`u${i + 1}`)} value={s.fiyat} onChange={(e) => yaz(i, { fiyat: e.target.value })} /></td>
                  <td><input className="giris-kutu" style={{ padding: '5px 6px', textAlign: 'right' }} inputMode="decimal" aria-label="KDV" onKeyDown={enter(`u${i + 1}`)} value={s.kdv} onChange={(e) => yaz(i, { kdv: e.target.value })} /></td>
                  <td style={{ ...sag, fontWeight: 600 }}>{t ? tl(t) : ''}</td>
                  <td>{s.urun_id && satirlar.length > 1 && <button className="dugme" style={{ padding: '2px 8px' }} onClick={() => setSatirlar((l) => l.filter((_, j) => j !== i))}>×</button>}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>{tupVar && !depo && <div className="uyari turuncu">Depo seçmezseniz tüpler stoğa girmez, Günlük Tüp Hesabı'na dolum olarak yazılmaz.</div>}{tupVar && depo && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={bosIade} onChange={(e) => setBosIade(e.target.checked)} />Dolu tüp karşılığı aynı adet boş tedarikçiye verildi (depodan boş düşülür)</label>}
            <small className="soluk">Kaydedince ürünlerin alış fiyatı bu faturadaki fiyatla güncellenir; kâr hesabı bu fiyatı kullanır.</small></div>
          <table style={{ minWidth: 260 }}><tbody>
            <tr><td className="soluk">KDV hariç</td><td style={sag}>{tl(hesap.toplam - hesap.kdv)}</td></tr>
            <tr><td className="soluk">KDV</td><td style={sag}>{tl(hesap.kdv)}</td></tr>
            <tr><td><b>Genel toplam</b></td><td style={{ ...sag, fontSize: 18, fontWeight: 800 }}>{tl(hesap.toplam)}</td></tr>
          </tbody></table>
        </div>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : 'Faturayı kaydet'}</button>
        </div>
      </div>
    </div>
  )
}
