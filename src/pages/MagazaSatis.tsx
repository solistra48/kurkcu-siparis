import { bankaBos, bankaUyar } from '../lib/bankaUyari'
import { istekBitti, istekNo } from '../lib/istek'
import { useEffect, useMemo, useState, useRef } from 'react'
import { pencereVar, useTuslar } from '../lib/tus'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl, tl2 } from '../lib/format'
import { depozitBul } from '../lib/depozit'
import { AdetKutusu, FiyatKutusu } from '../components/SepetKutulari'
import type { Fiyat } from '../lib/useSiparis'
import './klasik.css'
import './siparis.css'

// Dükkâna gelen müşteriye peşin satış: MAVA'daki MAĞAZA SATIŞ müşterisine yazılır, aynı anda teslim ve tahsil edilir
const MAGAZA_KODU = '39903' // magaza_satis() ile aynı
type Tup = 'bos' | 'depozitli' | 'emanet'
type Satir = { adet: number; fiyat?: number; tup: Tup }
const ODEME = [['nakit', 'Nakit'], ['kart', 'Kredi Kartı'], ['havale', 'Banka']] as const

// Her satış GEL-AL kategorisiyle başlar
const gelAl = (l: { id: number; ad: string }[]) => l.find((k) => k.ad === 'GEL-AL')?.id ?? null

export default function MagazaSatis() {
  const [urunler, setFiyatlar] = useState<Fiyat[] | null>(null)
  const [kategoriler, setKategoriler] = useState<{ id: number; ad: string }[]>([])
  const [grupFiyat, setGrupFiyat] = useState<Record<string, number>>({}) // `${grup_id}-${urun_id}` → fiyat
  const [kategori, setKategori] = useState<number | null>(null) // null = NORMAL
  const [ara, setAra] = useState('')
  const araRef = useRef<HTMLInputElement>(null)
  const [kategoriHazir, setKategoriHazir] = useState(false) // kategori gelmeden NORMAL fiyattan satılmasın
  const [tupler, setTupler] = useState<Set<number>>(new Set())
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  const [sekme, setSekme] = useState('')
  const [sepet, setSepet] = useState<Record<number, Satir>>({})
  const [odeme, setOdeme] = useState<string>('nakit')
  const [pos, setPos] = useState('')
  const [verilen, setVerilen] = useState('')
  const [notu, setNotu] = useState('')
  const [hata, setHata] = useState('')
  const [mesaj, setMesaj] = useState('')
  const [bekle, setBekle] = useState(false)

  useEffect(() => {
    void (async () => {
      const m = await sb.from('musteri').select('id').eq('mava_kodu', MAGAZA_KODU).maybeSingle()
      if (m.error || !m.data) { if (m.error) hataKaydet(m.error); setHata(m.error ? hataMetni(m.error) : 'MAĞAZA SATIŞ müşterisi bulunamadı.'); return }
      const [f, u] = await Promise.all([sb.rpc('musteri_fiyatlari', { p_musteri: m.data.id }), sb.from('urun').select('id').eq('bos_doner', true)])
      if (f.error || u.error) { hataKaydet(f.error ?? u.error); setHata(hataMetni(f.error ?? u.error)); return }
      const l = (f.data ?? []) as Fiyat[]
      setFiyatlar(l); setSekme(l[0]?.grup ?? 'Diğer'); setTupler(new Set((u.data ?? []).map((x) => x.id as number)))
    })()
    void (async () => {
      const [g, f] = await Promise.all([sb.from('musteri_grubu').select('id, ad').order('id'), sb.from('grup_fiyat').select('grup_id, urun_id, fiyat')])
      if (g.error || f.error) { hataKaydet(g.error ?? f.error); setHata(hataMetni(g.error ?? f.error)); setKategoriHazir(true); return }
      const k = (g.data ?? []).filter((x) => x.ad !== 'NORMAL')
      setKategoriler(k); setKategori(gelAl(k))
      setGrupFiyat(Object.fromEntries((f.data ?? []).map((x) => [`${x.grup_id}-${x.urun_id}`, Number(x.fiyat)]))); setKategoriHazir(true)
    })()
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
  }, [])

  // Seçili kategoride özel fiyatı olan ürün o fiyattan, diğerleri normal fiyattan satılır
  const kategoriFiyati = (id: number) => (kategori == null ? undefined : grupFiyat[`${kategori}-${id}`])
  const fiyatlar = !urunler || !kategoriHazir ? null : urunler.map((f) => ({ ...f, fiyat: kategoriFiyati(f.urun_id) ?? Number(f.fiyat), eski: Number(f.fiyat) }))
  const gruplar = useMemo(() => [...new Set((urunler ?? []).map((f) => f.grup ?? 'Diğer'))], [urunler])
  // "Depozitli" seçilen tüplerin depozitosu satışa kendiliğinden girer: { depozito ürünü: adet }
  const depozitolar = (l: Record<number, Satir>) => {
    const d: Record<number, number> = {}
    for (const u of urunler ?? []) {
      const x = l[u.urun_id], dep = x?.adet && x.tup === 'depozitli' && tupler.has(u.urun_id) ? depozitBul(u.ad, urunler ?? []) : undefined
      if (dep) d[dep.urun_id] = (d[dep.urun_id] ?? 0) + x.adet
    }
    return d
  }
  const oto = depozitolar(sepet)
  // Depozito elle de eklendiyse iki kez yazılmaz, büyük olan geçerlidir
  const adet = (id: number) => Math.max(sepet[id]?.adet ?? 0, oto[id] ?? 0)
  const satirlar = (fiyatlar ?? []).filter((f) => adet(f.urun_id) > 0).map((f) => {
    const s: Satir = { ...(sepet[f.urun_id] ?? { tup: 'bos' as const }), adet: adet(f.urun_id) }
    return { f, s, fiyat: s.fiyat ?? Number(f.fiyat) }
  })
  const toplam = satirlar.reduce((t, x) => t + x.fiyat * x.s.adet, 0)
  const yaz = (id: number, a: Partial<Satir>) => setSepet((s) => {
    const y: Satir = { ...(s[id] ?? { adet: 0, tup: 'bos' as const }), ...a }
    const c = { ...s }
    c[id] = y
    const d = depozitolar(c)
    for (const k of Object.keys(c).map(Number)) if (c[k].adet <= 0 && !d[k]) delete c[k] // adedi tüpten gelen depozitonun elle fiyatı kalır
    return c
  })
  const temizle = () => { setSepet({}); setKategori(gelAl(kategoriler)); setOdeme('nakit'); setPos(''); setVerilen(''); setNotu(''); setHata('') }
  const kategoriAd = kategoriler.find((k) => k.id === kategori)?.ad
  const nakitVerilen = Number(verilen.replace(/\./g, '').replace(',', '.')) || 0

  const tamamla = async () => {
    if (!satirlar.length || bekle) return
    if (toplam < 0 && odeme !== 'nakit') { setHata('Depozito iadesi nakit verilir. Ödemeyi Nakit seçin.'); return }
    if (toplam < 0 && !confirm(`Müşteriye ${tl(-toplam)} NAKİT verilecek ve kasadan düşülecek. Onaylıyor musunuz?`)) return
    if (odeme !== 'nakit' && !pos) { bankaUyar(() => setHata('Hangi banka olduğunu seçin.')); return }
    setBekle(true); setHata(''); setMesaj('')
    const govde = {
      grup_id: kategori ?? '', yontem: odeme, pos_id: odeme !== 'nakit' ? pos : '', notlar: notu.trim(),
      // depozitli tüpler önce: sunucu aynı boydaki depozitoyu ilk satırdan başlayarak eşler
      satirlar: [...satirlar].sort((a, b) => Number(b.s.tup === 'depozitli') - Number(a.s.tup === 'depozitli')).map(({ f, s }) => ({ urun_id: f.urun_id, adet: s.adet, ...(s.fiyat != null ? { elle_fiyat: s.fiyat } : {}), tup: s.tup })),
    }
    const { data, error } = await sb.rpc('magaza_satis', { p: { ...govde, istek: istekNo('magaza', govde) } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    istekBitti('magaza')
    temizle(); setMesaj(`${toplam < 0 ? 'Depozito iadesi yapıldı' : 'Satış tamamlandı'} · fiş ${data} · ${kategoriAd ? `${kategoriAd} · ` : ''}${tl(toplam)}`)
  }

  // "kizilay", "sisman" gibi Türkçe harfsiz yazılan da bulunur; arama bütün gruplara bakar
  const sade = (v: string) => v.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')
  const urunListesi = (fiyatlar ?? []).filter((f) => (ara.trim() ? sade(ara).trim().split(/\s+/).every((k) => sade(f.ad).includes(k)) : (f.grup ?? 'Diğer') === sekme))
  useTuslar(true, { F4: () => { if (!pencereVar()) { araRef.current?.focus(); araRef.current?.select() } } })

  return (
    <main className="klasik k-tam k-sade k-magaza">
      <div className="k-baslik">Mağaza Satış</div>
      {mesaj && <div className="k-mesaj tamam" role="status" onClick={() => setMesaj('')}>✓ {mesaj}</div>}
      {hata && <div className="k-mesaj hata">{hata}</div>}
      <div className="k-govde">
        <section className="k-sag">
          <div className="k-kategori">
            <b>KATEGORİ</b>
            <select className="k-kutu" aria-label="Kategori" value={kategori ?? ''} disabled={!kategoriHazir} onChange={(e) => setKategori(Number(e.target.value) || null)}>
              {[...kategoriler].sort((x, y) => Number(y.ad === 'GEL-AL') - Number(x.ad === 'GEL-AL')).map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
              <option value="">NORMAL</option>
            </select>
            <input ref={araRef} type="search" className="k-kutu k-ara" aria-label="Ürün ara" placeholder="🔍 Ürün ara (F4)" value={ara} onChange={(e) => setAra(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && ara.trim() && urunListesi.length) { setMesaj(''); yaz(urunListesi[0].urun_id, { adet: adet(urunListesi[0].urun_id) + 1 }); e.currentTarget.select() } if (e.key === 'Escape') setAra('') }} />
          </div>
          <div className="k-sekmeler">{gruplar.map((g) => <button key={g} className={sekme === g && !ara.trim() ? 'acik' : ''} onClick={() => { setAra(''); setSekme(g) }}>{g.toLocaleUpperCase('tr-TR')}</button>)}</div>
          <div className="k-magaza-urunler">
            {!fiyatlar && !hata && <p>Yükleniyor…</p>}
            {fiyatlar && ara.trim() && !urunListesi.length && <p>Bu isimde ürün yok.</p>}
            {urunListesi.map((f) => (
              <button key={f.urun_id} className={adet(f.urun_id) ? 'secili' : ''} onClick={() => { setMesaj(''); yaz(f.urun_id, { adet: adet(f.urun_id) + 1 }) }}>
                <span>{f.ad}</span><b>{tl2(f.fiyat)}{f.fiyat !== f.eski && <s>{tl2(f.eski)}</s>}</b>{adet(f.urun_id) > 0 && <i>{adet(f.urun_id)}</i>}
              </button>
            ))}
          </div>
        </section>
        <section className="k-sag">
          <div className="k-sepet">
            <table className="k-tablo sol">
              <thead><tr><th style={{ width: '36%' }}>ADI</th><th>MİKTARI</th><th>BİRİM FİYATI</th><th>TUTARI</th><th>TÜP</th></tr></thead>
              <tbody>
                {satirlar.map(({ f, s, fiyat }) => (
                  <tr key={f.urun_id}>
                    <td>{f.ad}</td>
                    <td>{s.adet === oto[f.urun_id] ? <span title="Depozitli seçilen tüpten geldi"><b>{s.adet}</b> <small className="soluk">otomatik</small></span> : <AdetKutusu ad={f.ad} adet={s.adet} yaz={(n) => yaz(f.urun_id, { adet: n })} />}</td>
                    <td><FiyatKutusu ad={f.ad} fiyat={fiyat} listeFiyati={Number(f.fiyat)} elle={s.fiyat != null} yaz={(n) => yaz(f.urun_id, { fiyat: n ?? undefined })} /></td>
                    <td><b>{tl2(fiyat * s.adet)}</b></td>
                    <td>{tupler.has(f.urun_id) && <select className="k-kutu" aria-label={`${f.ad} tüp durumu`} value={s.tup} onChange={(e) => { const tup = e.target.value as Tup; setHata(tup === 'depozitli' && !depozitBul(f.ad, urunler ?? []) ? `${f.ad} için depozito ürünü tanımlı değil, elle ekleyin.` : ''); yaz(f.urun_id, { tup }) }}><option value="bos">Boş alındı</option><option value="depozitli">Depozitli</option><option value="emanet">Emanet</option></select>}</td>
                  </tr>
                ))}
                {!satirlar.length && <tr><td colSpan={5} style={{ padding: 24, textAlign: 'center' }}>Soldan ürüne dokunarak ekleyin.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="k-toplam">{kategoriAd && <span className="k-kategori-ad">{kategoriAd} fiyatı</span>}<span>Toplam</span><b>{tl2(toplam)}</b></div>
          <div className="k-magaza-odeme">
            <div className="k-odeme-tipi">{ODEME.map(([k, v]) => <button key={k} className={odeme === k ? 'acik' : ''} aria-pressed={odeme === k} onClick={() => setOdeme(k)}>{v}</button>)}</div>
            {odeme !== 'nakit' && <select className="k-kutu" aria-label="Banka" {...bankaBos(pos)} value={pos} onChange={(e) => setPos(e.target.value)}><option value="">Banka seçin</option>{poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select>}
            {odeme === 'nakit' && <label>Verilen<input className="k-kutu" inputMode="decimal" value={verilen} onChange={(e) => setVerilen(e.target.value)} /><b>{nakitVerilen >= toplam && toplam > 0 ? `Para üstü: ${tl2(nakitVerilen - toplam)}` : ''}</b></label>}
            <input className="k-kutu" placeholder="Not (isteğe bağlı)" aria-label="Not" value={notu} onChange={(e) => setNotu(e.target.value)} />
          </div>
        </section>
      </div>
      <div className="k-alt"><div className="k-cubuk">
        <button className="k-btn kirmizi" disabled={!satirlar.length && kategori === gelAl(kategoriler)} onClick={temizle}>Temizle</button>
        <button className="k-btn yesil" disabled={!satirlar.length || bekle} onClick={tamamla}>✓ {bekle ? 'Kaydediliyor…' : `Satışı Tamamla${toplam ? ` · ${tl2(toplam)}` : ''}`}</button>
      </div></div>
    </main>
  )
}
