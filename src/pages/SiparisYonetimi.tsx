import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, saat, tarih, tl } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import './klasik.css'

type Ham = {
  id: number; fis_no: number; durum: string; odeme_durumu: string; belge_tipi: string; olusturuldu: string; teslim_zamani: string | null
  satis_grubu?: { ad: string } | null; notlar: string | null; plasiyer_id: number | null; alan_kullanici: string | null; tip: string | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null } | null
  plasiyer: { ad: string } | null; depo: { ad: string } | null
  satirlar: { id: number; adet: number; birim_fiyat: number; urun: { kod: string | null; ad: string } | null }[]
}
type Kolon = { k: string; ad: string; sag?: boolean; deger: (x: Ham) => string; sira?: (x: Ham) => number }

const DURUM: Record<string, string> = { yeni: 'Yeni Sipariş', yolda: 'Yolda', teslim: 'Teslim Edildi', iptal: 'İptal Edildi' }
const ODEME: Record<string, string> = { tahsil_edilecek: 'Tahsil Edilecek', tahsil_edildi: 'Tahsil Edildi', cari: 'Cari' }
const BELGE: Record<string, string> = { belgesiz: 'Belgesiz', yazarkasa: 'YazarKasa', irsaliye: 'İrsaliye', fatura: 'Fatura' }
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const kucuk = (s: string) => s.toLocaleLowerCase('tr-TR')
const tutar = (x: Ham) => x.satirlar.reduce((t, s) => t + Number(s.adet) * Number(s.birim_fiyat), 0)
const sure = (x: Ham) => (x.durum === 'teslim' && x.teslim_zamani ? Math.max(0, Math.round((+new Date(x.teslim_zamani) - +new Date(x.olusturuldu)) / 60000)) : null)
const SECIM = 'id, fis_no, durum, odeme_durumu, belge_tipi, olusturuldu, teslim_zamani, notlar, plasiyer_id, alan_kullanici, tip, musteri:musteri_id(ad, soyad, unvan), plasiyer:plasiyer_id(ad), satis_grubu:satis_grubu_id(ad), depo:depo_id(ad), satirlar:siparis_satir(id, adet, birim_fiyat, urun:urun_id(kod, ad))'
const SAYFA = 1000
type Plasiyer = { id: number; ad: string; depo?: { id: number }[] }

export default function SiparisYonetimi({ siparisAl }: { siparisAl: () => void }) {
  const [bas, setBas] = useState(bugun())
  const [bit, setBit] = useState(bugun())
  const [durum, setDurum] = useState('')
  const [q, setQ] = useState('')
  const [suz, setSuz] = useState<Record<string, string>>({})
  const [sirala, setSirala] = useState<{ k: string; ters: boolean }>({ k: 'tarih', ters: true })
  const [liste, setListe] = useState<Ham[] | null>(null)
  const [secili, setSecili] = useState<Set<number>>(new Set())
  const [acik, setAcik] = useState<number | null>(null)
  const [duzenle, setDuzenle] = useState<Ham | null>(null)
  const [kisiler, setKisiler] = useState<Record<string, string>>({})
  const [plasiyerler, setPlasiyerler] = useState<Plasiyer[]>([])
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)

  useEffect(() => {
    sb.from('personel').select('user_id, ad').then(({ data }) => setKisiler(Object.fromEntries((data ?? []).map((x) => [x.user_id, x.ad]))))
    sb.from('plasiyer').select('id, ad, depo(id)').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPlasiyerler((data ?? []) as Plasiyer[]))
  }, [])

  const getir = useCallback(async () => {
    const hepsi: Ham[] = []
    for (let i = 0; ; i += SAYFA) {
      let s = sb.from('siparis').select(SECIM).gte('olusturuldu', `${bas}T00:00:00+03:00`).lte('olusturuldu', `${bit}T23:59:59.999+03:00`)
      if (durum) s = s.eq('durum', durum)
      const { data, error } = await s.order('id', { ascending: false }).range(i, i + SAYFA - 1)
      if (error) throw error
      hepsi.push(...((data ?? []) as unknown as Ham[]))
      if ((data?.length ?? 0) < SAYFA) return hepsi
    }
  }, [bas, bit, durum])
  const [surum, setSurum] = useState(0)
  const yenile = () => setSurum((x) => x + 1)
  // Süzgeç değişince eski sorgunun geç gelen cevabı yenisinin üstüne yazmasın
  useEffect(() => {
    let iptal = false
    getir().then((l) => { if (!iptal) { setListe(l); setHata('') } }, (e) => { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)) } })
    return () => { iptal = true }
  }, [getir, surum])
  useEffect(() => { setSecili(new Set()); setAcik(null); setListe(null) }, [bas, bit, durum])
  useEffect(() => {
    const k = sb.channel('siparis-yonetimi').on('postgres_changes', { event: '*', schema: 'public', table: 'siparis' }, yenile).subscribe()
    return () => { sb.removeChannel(k) }
  }, [])

  const kolonlar = useMemo<Kolon[]>(() => [
    { k: 'fis', ad: 'FİŞ NO', deger: (x) => String(x.fis_no), sira: (x) => x.fis_no },
    { k: 'tarih', ad: 'TARİH', deger: (x) => `${tarih(x.olusturuldu)} ${saat(x.olusturuldu)}`, sira: (x) => +new Date(x.olusturuldu) },
    { k: 'durum', ad: 'DURUM', deger: (x) => DURUM[x.durum] ?? x.durum },
    { k: 'alan', ad: 'SİPARİŞİ ALAN', deger: (x) => kisiler[x.alan_kullanici ?? ''] ?? '' },
    { k: 'plasiyer', ad: 'PLASİYER', deger: (x) => x.plasiyer?.ad ?? '' },
    { k: 'depo', ad: 'DEPO', deger: (x) => x.depo?.ad ?? '' },
    { k: 'odeme', ad: 'ÖDEME DURUMU', deger: (x) => (x.tip === 'ariza' ? 'Arıza kaydı' : ODEME[x.odeme_durumu] ?? x.odeme_durumu) },
    { k: 'musteri', ad: 'MÜŞTERİ', deger: (x) => (x.musteri ? adSoyad(x.musteri) : '') },
    { k: 'tutar', ad: 'TUTAR', sag: true, deger: (x) => tl(tutar(x)), sira: tutar },
    { k: 'belge', ad: 'BELGE TÜRÜ', deger: (x) => BELGE[x.belge_tipi] ?? x.belge_tipi },
    { k: 'tzaman', ad: 'T. TARİH-SAAT', deger: (x) => (x.durum === 'teslim' && x.teslim_zamani ? `${tarih(x.teslim_zamani)} ${saat(x.teslim_zamani)}` : x.durum === 'iptal' ? '' : 'Daha teslim edilmedi'), sira: (x) => +new Date(x.teslim_zamani ?? 0) },
    { k: 'sure', ad: 'T. SÜRESİ', sag: true, deger: (x) => { const s = sure(x); return s == null ? '' : `${s} dk` }, sira: (x) => sure(x) ?? -1 },
  ], [kisiler])

  const gorunen = useMemo(() => {
    const ara = kucuk(q.trim())
    const l = (liste ?? []).filter((x) => kolonlar.every((c) => !suz[c.k]?.trim() || kucuk(c.deger(x)).includes(kucuk(suz[c.k].trim())))
      && (!ara || kolonlar.some((c) => kucuk(c.deger(x)).includes(ara))))
    const c = kolonlar.find((z) => z.k === sirala.k)!
    l.sort((a, b) => (c.sira ? c.sira(a) - c.sira(b) : c.deger(a).localeCompare(c.deger(b), 'tr')) * (sirala.ters ? -1 : 1))
    return l
  }, [liste, q, suz, sirala, kolonlar])
  // İşlemler sadece ekranda görünen seçili satırlara uygulanır
  const secilenler = gorunen.filter((x) => secili.has(x.id))
  const toplam = gorunen.filter((x) => x.durum !== 'iptal').reduce((t, x) => t + tutar(x), 0)

  const sec = (id: number) => setSecili((s) => { const y = new Set(s); if (!y.delete(id)) y.add(id); return y })
  const guncelle = async (idler: number[], alanlar: Record<string, unknown>) => {
    setBekle(true)
    const { error } = await sb.from('siparis').update(alanlar).in('id', idler)
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return false }
    yenile(); return true
  }
  const iptalEt = async () => {
    const l = secilenler.filter((x) => x.durum !== 'iptal')
    if (!l.length) return
    const teslim = l.filter((x) => x.durum === 'teslim').length
    const ad = l.length === 1 ? `${adSoyad(l[0].musteri ?? {})} siparişi (fiş ${l[0].fis_no})` : `Seçili ${l.length} sipariş`
    if (confirm(`${ad} iptal edilsin mi?${teslim ? `\n\nDikkat: ${teslim} tanesi teslim edilmiş.` : ''}`) && await guncelle(l.map((x) => x.id), { durum: 'iptal' })) setSecili(new Set())
  }
  const excel = () => {
    const l = secilenler.length ? secilenler : gorunen
    tabloExcel(`siparisler-${bas}-${bit}`, `Siparişler ${tarih(bas)} – ${tarih(bit)}`, kolonlar.map((c) => c.ad), l.map((x) => kolonlar.map((c) => (c.k === 'tutar' ? tutar(x) : c.deger(x)))))
      .catch((e) => { hataKaydet(e); setHata(hataMetni(e)) })
  }

  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Sipariş Yönetimi</div>
      <div className="k-arac">
        <button className="k-btn yesil" onClick={siparisAl}>+ Ekle</button>
        <button className="k-btn mavi" disabled={secilenler.length !== 1} onClick={() => setDuzenle(secilenler[0])}>Düzenle</button>
        <button className="k-btn kirmizi" disabled={bekle || !secilenler.some((x) => x.durum !== 'iptal')} onClick={iptalEt}>İptal</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={excel}>Excel</button>
        <button className="k-btn beyaz" disabled={!gorunen.length} onClick={() => print()}>Yazdır</button>
        <select className="k-kutu" aria-label="Belge türünü değiştir" disabled={bekle || !secilenler.length} value="" onChange={(e) => e.target.value && guncelle(secilenler.map((x) => x.id), { belge_tipi: e.target.value })}>
          <option value="">Belge Türü…</option>{Object.entries(BELGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {secilenler.length > 0 && <b>{secilenler.length} seçili</b>}
      </div>
      <div className="k-arac">
        <input type="date" className="k-kutu" value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç tarihi" />
        <input type="date" className="k-kutu" value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş tarihi" />
        <select className="k-kutu" value={durum} onChange={(e) => setDurum(e.target.value)} aria-label="Sipariş durumu">
          <option value="">Bütün durumlar</option>{Object.entries(DURUM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="k-btn mavi" onClick={yenile}>Yenile</button>
        <label className="k-ara">Ara: <input className="k-kutu" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      <div className="k-liste">
        <table className="k-tablo">
          <thead>
            <tr>
              <th className="k-isaret"><input type="checkbox" aria-label="Hepsini seç" checked={gorunen.length > 0 && secilenler.length === gorunen.length} onChange={(e) => setSecili(new Set(e.target.checked ? gorunen.map((x) => x.id) : []))} /></th>
              {kolonlar.map((c) => <th key={c.k} aria-sort={sirala.k === c.k ? (sirala.ters ? 'descending' : 'ascending') : undefined}>
                <button onClick={() => setSirala((s) => ({ k: c.k, ters: s.k === c.k ? !s.ters : false }))}>{c.ad}{sirala.k === c.k ? (sirala.ters ? ' ▼' : ' ▲') : ''}</button></th>)}
            </tr>
            <tr className="k-suz"><th />{kolonlar.map((c) => <th key={c.k}><input className="k-kutu" placeholder="Ara" aria-label={`${c.ad} ara`} value={suz[c.k] ?? ''} onChange={(e) => setSuz((s) => ({ ...s, [c.k]: e.target.value }))} /></th>)}</tr>
          </thead>
          <tbody>
            {gorunen.map((x) => (
              <Fragment key={x.id}>
                <tr className={`tikla d-${x.durum} ${secili.has(x.id) ? 'secili' : ''}`} onClick={() => setAcik(acik === x.id ? null : x.id)} onDoubleClick={() => setDuzenle(x)}>
                  <td className="k-isaret" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Fiş ${x.fis_no} seç`} checked={secili.has(x.id)} onChange={() => sec(x.id)} /></td>
                  {kolonlar.map((c) => <td key={c.k} style={c.sag ? { textAlign: 'right' } : undefined}>{c.deger(x)}</td>)}
                </tr>
                {acik === x.id && <tr className="k-detay"><td /><td colSpan={kolonlar.length}><Detay x={x} /></td></tr>}
              </Fragment>
            ))}
            {!gorunen.length && <tr><td colSpan={kolonlar.length + 1} style={{ padding: 18 }}>{liste ? 'Bu süzgece uyan sipariş yok.' : hata ? 'Liste alınamadı.' : 'Yükleniyor…'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="k-toplam"><span>{gorunen.length} sipariş{liste && gorunen.length !== liste.length ? ` (toplam ${liste.length})` : ''}</span><span>Toplam (iptaller hariç): {tl(toplam)}</span></div>
      {duzenle && <Duzenle x={duzenle} plasiyerler={plasiyerler} kapat={() => setDuzenle(null)} kaydet={async (a) => { if (await guncelle([duzenle.id], a)) setDuzenle(null) }} bekle={bekle} hata={hata} />}
    </main>
  )
}

function Detay({ x }: { x: Ham }) {
  return <>
    {x.satirlar.length > 0 && <table className="k-tablo sol">
      <thead><tr><th>Stok Kodu</th><th>Stok Adı</th><th>Miktar</th><th>KDV Dahil Birim Fiyat</th><th>Toplam Tutar</th></tr></thead>
      <tbody>{x.satirlar.map((s) => <tr key={s.id}><td>{s.urun?.kod}</td><td>{s.urun?.ad}</td><td>{Number(s.adet)}</td><td>{tl(s.birim_fiyat)}</td><td>{tl(Number(s.adet) * Number(s.birim_fiyat))}</td></tr>)}</tbody>
    </table>}
    {x.satis_grubu && <p><b>Mağaza satış kategorisi:</b> {x.satis_grubu.ad}</p>}
    {x.notlar && <p><b>Not:</b> {x.notlar}</p>}
    {!x.satirlar.length && !x.notlar && 'Siparişte ürün yok.'}
  </>
}

function Duzenle({ x, plasiyerler, kapat, kaydet, bekle, hata }: { x: Ham; plasiyerler: Plasiyer[]; kapat: () => void; kaydet: (a: Record<string, unknown>) => void; bekle: boolean; hata: string }) {
  const [plasiyer, setPlasiyer] = useState<number | ''>(x.plasiyer_id ?? '')
  const [belge, setBelge] = useState(x.belge_tipi)
  const [notu, setNotu] = useState(x.notlar ?? '')
  // Stok, siparişin deposundan düşer: plasiyer değişince depo da yeni plasiyerin deposu olmalı
  const plasiyerAlani = () => (plasiyer === (x.plasiyer_id ?? '') ? {} : { plasiyer_id: plasiyer || null, depo_id: plasiyerler.find((p) => p.id === plasiyer)?.depo?.map((d) => d.id).sort((a, b) => a - b)[0] ?? null })
  const bitti = x.durum === 'teslim' || x.durum === 'iptal'
  const secenek: Plasiyer[] = x.plasiyer_id && !plasiyerler.some((p) => p.id === x.plasiyer_id) ? [{ id: x.plasiyer_id, ad: x.plasiyer?.ad ?? '' }, ...plasiyerler] : plasiyerler
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" role="dialog" aria-label="Sipariş düzenleme" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18 }}>Sipariş Düzenleme · fiş {x.fis_no}</h2>
        <span><b>{adSoyad(x.musteri ?? {})}</b> · {DURUM[x.durum] ?? x.durum} · {tl(tutar(x))}</span>
        <label className="alan">Plasiyer<select className="giris-kutu" disabled={bitti} value={plasiyer} onChange={(e) => setPlasiyer(Number(e.target.value) || '')}><option value="">Atanmamış</option>{secenek.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>
        {bitti && <small className="soluk">Teslim ya da iptal edilmiş siparişte plasiyer değişmez.</small>}
        <label className="alan">Belge tipi<select className="giris-kutu" value={belge} onChange={(e) => setBelge(e.target.value)}>{Object.entries(BELGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="alan">Not<textarea className="giris-kutu" rows={3} value={notu} onChange={(e) => setNotu(e.target.value)} /></label>
        <Detay x={{ ...x, notlar: null }} />
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle} onClick={() => kaydet({ ...(bitti ? {} : plasiyerAlani()), belge_tipi: belge, notlar: notu.trim() || null })}>Kaydet</button>
        </div>
      </div>
    </div>
  )
}
