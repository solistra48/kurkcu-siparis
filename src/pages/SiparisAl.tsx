import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, tarih, saat, dakikaGecti, telefonGoster, adSoyad, hataMetni } from '../lib/format'

type Sonuc = { id: number; mava_kodu: string | null; ad: string | null; soyad: string | null; grup: string | null; cari_verilir: boolean; telefon: string | null; adres: string | null; semt: string | null }
type Adres = { id: number; tip: string | null; metin: string | null; tarif: string | null; apartman: string | null; dis_kapi: string | null; ic_kapi: string | null; varsayilan: boolean; enlem: number | null; boylam: number | null; semt: { ad: string; bolge_id: number | null } | null; mahalle: { ad: string } | null; sokak: { ad: string } | null }
type Musteri = { id: number; mava_kodu: string | null; ad: string | null; soyad: string | null; unvan: string | null; cari_verilir: boolean; notlar: string | null; grup: { ad: string } | null; adresler: Adres[]; telefonlar: { numara: string; ana: boolean }[] }
type Fiyat = { urun_id: number; ad: string; grup: string | null; grup_sira: number; fiyat: number; normal_fiyat: number; kaynak: 'ozel' | 'grup' | 'normal' }
type Plasiyer = { id: number; ad: string; bolge_id: number | null; bolge: { ad: string } | null }
type GecmisSiparis = { id: number; fis_no: number; durum: string; olusturuldu: string; satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[] }

const kaynakEtiket = { ozel: ['Özel fiyat', 'turuncu'], grup: ['Grup fiyatı', 'mavi'], normal: ['Normal', ''] } as const
const urunKisa = (ad: string) => ad.replace(/^BOZDOĞAN MADRAN /, '').replace(/ LPG/, '').toLocaleLowerCase('tr-TR').replace(/(^|\s)\S/g, (h) => h.toLocaleUpperCase('tr-TR'))

export default function SiparisAl() {
  const [arama, setArama] = useState('')
  const [sonuclar, setSonuclar] = useState<Sonuc[]>([])
  const [araniyor, setAraniyor] = useState(false)
  const [gelenArama, setGelenArama] = useState<string | null>(null)
  const [musteri, setMusteri] = useState<Musteri | null>(null)
  const [adresId, setAdresId] = useState<number | null>(null)
  const [fiyatlar, setFiyatlar] = useState<Fiyat[]>([])
  const [gecmis, setGecmis] = useState<GecmisSiparis[]>([])
  const [sekme, setSekme] = useState<string>('')
  const [sepet, setSepet] = useState<Record<number, number>>({})
  const [plasiyerler, setPlasiyerler] = useState<Plasiyer[]>([])
  const [plasiyerId, setPlasiyerId] = useState<number | null>(null)
  const [odeme, setOdeme] = useState<'tahsil_edilecek' | 'tahsil_edildi' | 'cari'>('tahsil_edilecek')
  const [belge, setBelge] = useState<'belgesiz' | 'yazarkasa' | 'irsaliye' | 'fatura'>('belgesiz')
  const [ileri, setIleri] = useState('')
  const [dna, setDna] = useState('')
  const [notlar, setNotlar] = useState('')
  const [kayit, setKayit] = useState<{ durum: 'bos' | 'kaydediliyor' | 'tamam' | 'hata'; mesaj?: string }>({ durum: 'bos' })
  const [yeniAcik, setYeniAcik] = useState(false)
  const aramaRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    sb.from('plasiyer').select('id, ad, bolge_id, bolge(ad)').eq('aktif', true).order('id')
      .then(({ data, error }) => { if (error) hataKaydet(error); else setPlasiyerler(data as unknown as Plasiyer[]) })
  }, [])

  const musteriAc = useCallback(async (id: number) => {
    setSonuclar([]); setKayit({ durum: 'bos' }); setSepet({}); setNotlar(''); setDna(''); setIleri(''); setOdeme('tahsil_edilecek')
    const [m, f, g] = await Promise.all([
      sb.from('musteri').select('id, mava_kodu, ad, soyad, unvan, cari_verilir, notlar, grup:musteri_grubu(ad), adresler:adres(id, tip, metin, tarif, apartman, dis_kapi, ic_kapi, varsayilan, enlem, boylam, semt(ad, bolge_id), mahalle(ad), sokak(ad)), telefonlar:musteri_telefon(numara, ana)').eq('id', id).single(),
      sb.rpc('musteri_fiyatlari', { p_musteri: id }),
      sb.from('siparis').select('id, fis_no, durum, olusturuldu, satirlar:siparis_satir(adet, birim_fiyat, urun(ad))').eq('musteri_id', id).neq('durum', 'iptal').order('olusturuldu', { ascending: false }).limit(4),
    ])
    if (m.error) { hataKaydet(m.error); setKayit({ durum: 'hata', mesaj: hataMetni(m.error) }); return }
    const mm = m.data as unknown as Musteri
    mm.adresler.sort((a, b) => Number(b.varsayilan) - Number(a.varsayilan))
    setMusteri(mm)
    setFiyatlar((f.data ?? []) as Fiyat[])
    setGecmis((g.data ?? []) as unknown as GecmisSiparis[])
    const ilk = mm.adresler[0]
    setAdresId(ilk?.id ?? null)
    setSekme(((f.data ?? []) as Fiyat[])[0]?.grup ?? '')
  }, [])

  const ara = useCallback(async (q: string, otomatikAc = false) => {
    if (q.trim().length < 2) { setSonuclar([]); return }
    setAraniyor(true)
    const { data, error } = await sb.rpc('musteri_ara', { q })
    setAraniyor(false)
    if (error) { hataKaydet(error); return }
    const s = (data ?? []) as Sonuc[]
    if (otomatikAc && s.length === 1) musteriAc(s[0].id)
    else setSonuclar(s)
  }, [musteriAc])

  // Telefon çalınca açılan adres: ?no=05321234567
  useEffect(() => {
    const no = new URLSearchParams(location.search).get('no')
    if (!no) return
    setGelenArama(no); setArama(no)
    sb.from('arama').insert({ numara: no.replace(/\D/g, ''), kaynak: 'sabit' }).then(({ error }) => error && hataKaydet(error))
    ara(no, true)
  }, [ara])

  useEffect(() => {
    if (gelenArama && arama === gelenArama) return
    const t = setTimeout(() => ara(arama), 300)
    return () => clearTimeout(t)
  }, [arama, ara, gelenArama])

  const adres = musteri?.adresler.find((a) => a.id === adresId) ?? null
  // Adresin semtinden plasiyer öner
  useEffect(() => {
    const bolge = adres?.semt?.bolge_id
    const p = plasiyerler.find((x) => x.bolge_id === bolge) ?? plasiyerler.find((x) => x.ad === 'Dükkan Hesabı')
    setPlasiyerId(p?.id ?? null)
  }, [adres, plasiyerler])

  const gruplar = useMemo(() => [...new Set(fiyatlar.map((f) => f.grup ?? 'Diğer'))], [fiyatlar])
  const fiyatMap = useMemo(() => Object.fromEntries(fiyatlar.map((f) => [f.urun_id, f])), [fiyatlar])
  const satirlar = Object.entries(sepet).map(([id, adet]) => ({ f: fiyatMap[Number(id)], adet })).filter((x) => x.f)
  const toplam = satirlar.reduce((s, x) => s + Number(x.f.fiyat) * x.adet, 0)
  const bekleyen = gecmis.filter((g) => g.durum === 'yeni' || g.durum === 'yolda')
  const ekle = (id: number, d = 1) => setSepet((s) => { const n = Math.round(((s[id] ?? 0) + d) * 2) / 2; const c = { ...s }; if (n <= 0) delete c[id]; else c[id] = n; return c })

  const tekrarla = (g: GecmisSiparis) => {
    const yeni: Record<number, number> = {}
    for (const s of g.satirlar) {
      const f = fiyatlar.find((x) => x.ad === s.urun?.ad)
      if (f) yeni[f.urun_id] = (yeni[f.urun_id] ?? 0) + Number(s.adet)
    }
    setSepet(yeni)
  }

  const kaydet = async () => {
    if (!musteri || satirlar.length === 0) return
    setKayit({ durum: 'kaydediliyor' })
    const { data, error } = await sb.rpc('siparis_kaydet', { p: {
      musteri_id: musteri.id, adres_id: adresId, plasiyer_id: plasiyerId, odeme_durumu: odeme, belge_tipi: belge,
      dna_sifresi: dna, notlar, ileri_tarih: ileri ? new Date(ileri).toISOString() : '',
      satirlar: satirlar.map((x) => ({ urun_id: x.f.urun_id, adet: x.adet })),
    } })
    if (error) { hataKaydet(error); setKayit({ durum: 'hata', mesaj: hataMetni(error) }); return }
    const fis = (data as { fis_no: number }[])?.[0]?.fis_no
    const p = plasiyerler.find((x) => x.id === plasiyerId)
    setKayit({ durum: 'tamam', mesaj: `Sipariş kaydedildi · fiş ${fis}${p ? ` · ${p.ad}` : ''}` })
    setSepet({})
    musteriAc(musteri.id).then(() => setKayit({ durum: 'tamam', mesaj: `Sipariş kaydedildi · fiş ${fis}${p ? ` · ${p.ad}` : ''}` }))
  }

  const temizle = () => {
    setMusteri(null); setSepet({}); setArama(''); setGelenArama(null); setKayit({ durum: 'bos' })
    history.replaceState(null, '', location.pathname + location.hash)
    aramaRef.current?.focus()
  }

  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) kaydet()
      if (e.key === 'Escape') temizle()
    }
    addEventListener('keydown', tus)
    return () => removeEventListener('keydown', tus)
  })

  return (
    <main className="sayfa">
      {gelenArama && (
        <div className="uyari turuncu" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
          <b>Gelen arama</b><span>{telefonGoster(gelenArama)}</span>
          <span className="soluk">{musteri ? 'kayıtlı müşteri' : sonuclar.length > 1 ? `${sonuclar.length} müşteride kayıtlı, seçin` : araniyor ? 'aranıyor…' : 'kayıtlı müşteri bulunamadı'}</span>
        </div>
      )}

      <div className="uc-kolon">
        {/* Sol: müşteri */}
        <section style={{ flex: '1 1 320px', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="kart">
            <input ref={aramaRef} autoFocus className="giris-kutu" placeholder="Telefon, isim, apartman ya da MAVA kodu" value={arama}
              onChange={(e) => { setGelenArama(null); setArama(e.target.value) }} aria-label="Müşteri ara" />
            {araniyor && <span className="soluk kucuk">Aranıyor…</span>}
            {sonuclar.length > 0 && (
              <div className="sonuclar">
                {sonuclar.map((s) => (
                  <button key={s.id} className="sonuc" onClick={() => musteriAc(s.id)}>
                    <span><b>{adSoyad(s)}</b><span className="soluk kucuk" style={{ display: 'block' }}>{telefonGoster(s.telefon)} · {s.semt ?? 'semt yok'} · {s.grup}</span>
                      <span className="soluk kucuk" style={{ display: 'block' }}>{s.adres}</span></span>
                    {!s.cari_verilir && <span className="etiket kirmizi">peşin</span>}
                  </button>
                ))}
              </div>
            )}
            {!musteri && arama.length >= 2 && !araniyor && sonuclar.length === 0 && (
              <button className="dugme" onClick={() => setYeniAcik(true)}>+ Yeni müşteri ekle</button>
            )}
          </div>

          {musteri && (
            <div className="kart">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <div><h1 style={{ fontSize: 22 }}>{adSoyad(musteri)}</h1><div className="soluk kucuk">MAVA kodu {musteri.mava_kodu ?? '—'}</div></div>
                <button className="dugme" onClick={temizle} title="Esc">Kapat</button>
              </div>
              <div className="etiketler">
                <span className="etiket mavi">Grup: {musteri.grup?.ad ?? 'NORMAL'}</span>
                {musteri.cari_verilir ? <span className="etiket yesil">Veresiye verilir</span> : <span className="etiket kirmizi">Cari verilmez · peşin</span>}
                {musteri.adresler.length > 1 && <span className="etiket">{musteri.adresler.length} adres</span>}
              </div>
              {bekleyen.length > 0 && (
                <div className="uyari turuncu">Bekleyen siparişi var: fiş {bekleyen[0].fis_no}, {dakikaGecti(bekleyen[0].olusturuldu)} dk önce · {bekleyen[0].durum === 'yolda' ? 'yolda' : 'henüz çıkmadı'}</div>
              )}
              {musteri.adresler.length > 1 && (
                <select className="giris-kutu" value={adresId ?? ''} onChange={(e) => setAdresId(Number(e.target.value))} aria-label="Adres">
                  {musteri.adresler.map((a) => <option key={a.id} value={a.id}>{a.tip ?? 'Adres'} · {a.metin}</option>)}
                </select>
              )}
              {adres && (
                <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                  <b>{adres.tip ? `${adres.tip} · ` : ''}</b>{adres.metin}
                  {(adres.apartman || adres.dis_kapi) && <div className="soluk">{[adres.apartman, adres.dis_kapi && `No ${adres.dis_kapi}`, adres.ic_kapi && `D ${adres.ic_kapi}`].filter(Boolean).join(' · ')}</div>}
                  {adres.tarif && <div className="soluk">Tarif: {adres.tarif}</div>}
                  <div className="soluk kucuk">{[adres.semt?.ad, adres.mahalle?.ad, adres.sokak?.ad].filter(Boolean).join(' / ')}</div>
                </div>
              )}
              <div className="soluk kucuk">Telefon: {musteri.telefonlar.map((t) => telefonGoster(t.numara)).join(' · ') || '—'}</div>
              {gecmis.length > 0 && (
                <div style={{ fontSize: 13 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Son siparişler</div>
                  {gecmis.slice(0, 3).map((g) => (
                    <div key={g.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 0', borderTop: '1px solid var(--cizgi2)' }}>
                      <span>{tarih(g.olusturuldu)} · {g.satirlar.map((s) => `${urunKisa(s.urun?.ad ?? '')} ×${Number(s.adet)}`).join(', ')}</span>
                      <button className="dugme" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => tekrarla(g)}>Tekrarla</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Orta: ürünler */}
        <section className="kart" style={{ flex: '2 1 420px', minWidth: 0 }}>
          {!musteri ? <p className="soluk" style={{ margin: 0 }}>Önce müşteriyi seçin. Telefon çalınca müşteri kendiliğinden açılır.</p> : (
            <>
              <div className="secim" style={{ flexWrap: 'wrap' }}>
                {gruplar.map((g) => <button key={g} className={sekme === g ? 'acik' : ''} style={{ flex: '0 0 auto', borderRadius: 99, padding: '8px 14px' }} onClick={() => setSekme(g)}>{g}</button>)}
              </div>
              <div className="urunler">
                {fiyatlar.filter((f) => (f.grup ?? 'Diğer') === sekme).map((f) => {
                  const q = sepet[f.urun_id] ?? 0
                  const [et, renk] = kaynakEtiket[f.kaynak]
                  return (
                    <button key={f.urun_id} className={`urun ${q ? 'secili' : ''}`} onClick={() => ekle(f.urun_id)}>
                      <span className="ad">{urunKisa(f.ad)}</span>
                      <span><span className="fiyat">{tl(f.fiyat)}</span>{Number(f.fiyat) !== Number(f.normal_fiyat) && <s>{tl(f.normal_fiyat)}</s>}</span>
                      <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className={`etiket ${renk}`}>{et}</span>{q > 0 && <b style={{ color: 'var(--vurgu)' }}>× {q}</b>}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="soluk kucuk" style={{ margin: 0 }}>Fiyat sırası: müşteriye özel › grup › normal. Üstü çizili rakam normal fiyattır.</p>
            </>
          )}
        </section>

        {/* Sağ: sipariş */}
        <section className="kart" style={{ flex: '1 1 320px', maxWidth: 420 }}>
          <h2 style={{ fontSize: 17 }}>Sipariş</h2>
          {satirlar.length === 0 ? <p className="soluk kucuk" style={{ margin: 0 }}>Ürüne dokunarak ekleyin.</p> : (
            <table className="liste">
              <thead><tr><th>Ürün</th><th style={{ textAlign: 'center' }}>Adet</th><th className="sag">Tutar</th></tr></thead>
              <tbody>
                {satirlar.map(({ f, adet }) => (
                  <tr key={f.urun_id}>
                    <td>{urunKisa(f.ad)}<div className="soluk kucuk">{tl(f.fiyat)} / adet</div></td>
                    <td style={{ textAlign: 'center' }}><span className="adet">
                      <button aria-label="Azalt" onClick={() => ekle(f.urun_id, -1)}>−</button><b>{adet}</b><button aria-label="Artır" onClick={() => ekle(f.urun_id, 1)}>+</button>
                    </span><div><button className="kucuk" style={{ border: 'none', background: 'none', color: 'var(--soluk)' }} onClick={() => ekle(f.urun_id, 0.5)}>+ yarım</button></div></td>
                    <td className="sag"><b>{tl(Number(f.fiyat) * adet)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="toplam"><span>Toplam</span><b>{tl(toplam)}</b></div>

          <label className="alan">Plasiyer
            <select className="giris-kutu" value={plasiyerId ?? ''} onChange={(e) => setPlasiyerId(Number(e.target.value) || null)}>
              <option value="">— seçin —</option>
              {plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad} · {p.bolge?.ad}</option>)}
            </select>
          </label>

          <div className="alan" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>Ödeme
            <div className="secim">
              <button className={odeme === 'tahsil_edilecek' ? 'acik' : ''} onClick={() => setOdeme('tahsil_edilecek')}>Kapıda tahsil</button>
              <button className={odeme === 'tahsil_edildi' ? 'acik' : ''} onClick={() => setOdeme('tahsil_edildi')}>Ödendi</button>
              <button className={odeme === 'cari' ? 'acik' : ''} disabled={!musteri?.cari_verilir} onClick={() => setOdeme('cari')}>Cari (veresiye)</button>
            </div>
            {musteri && !musteri.cari_verilir && <span className="kucuk" style={{ color: 'var(--kirmizi-yazi)', fontWeight: 400 }}>Cari verilmez: plasiyer tahsil etmeden sipariş kapanmaz.</span>}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>Belge
            <div className="secim">
              {(['belgesiz', 'yazarkasa', 'irsaliye', 'fatura'] as const).map((b) => (
                <button key={b} className={belge === b ? 'acik' : ''} onClick={() => setBelge(b)}>{{ belgesiz: 'Belgesiz', yazarkasa: 'YazarKasa', irsaliye: 'İrsaliye', fatura: 'Fatura' }[b]}</button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <label className="alan" style={{ flex: 1 }}>İleri tarih
              <input className="giris-kutu" type="datetime-local" value={ileri} onChange={(e) => setIleri(e.target.value)} />
            </label>
            <label className="alan" style={{ flex: 1 }}>DNA şifresi
              <input className="giris-kutu" value={dna} onChange={(e) => setDna(e.target.value)} placeholder="Milangaz kampanya" />
            </label>
          </div>
          <label className="alan">Not
            <input className="giris-kutu" value={notlar} onChange={(e) => setNotlar(e.target.value)} placeholder="Örn. zile basmayın, arayın" />
          </label>

          {kayit.durum === 'hata' && <div className="uyari kirmizi">{kayit.mesaj}</div>}
          {kayit.durum === 'tamam' && <div className="uyari yesil">{kayit.mesaj}</div>}
          <button className="dugme ana buyuk" disabled={!musteri || satirlar.length === 0 || kayit.durum === 'kaydediliyor'} onClick={kaydet}>
            {kayit.durum === 'kaydediliyor' ? 'Kaydediliyor…' : 'Siparişi kaydet (Ctrl+Enter)'}
          </button>
          {gecmis[0] && <span className="soluk kucuk">Son sipariş {tarih(gecmis[0].olusturuldu)} {saat(gecmis[0].olusturuldu)}</span>}
        </section>
      </div>

      {yeniAcik && <YeniMusteri ilk={arama} kapat={() => setYeniAcik(false)} acildi={(id) => { setYeniAcik(false); musteriAc(id) }} />}
    </main>
  )
}

function YeniMusteri({ ilk, kapat, acildi }: { ilk: string; kapat: () => void; acildi: (id: number) => void }) {
  const rakam = ilk.replace(/\D/g, '')
  const [f, setF] = useState({ ad: rakam ? '' : ilk, soyad: '', telefon: rakam, semt_id: '', metin: '', tarif: '' })
  const [semtler, setSemtler] = useState<{ id: number; ad: string }[]>([])
  const [hata, setHata] = useState('')
  useEffect(() => { sb.from('semt').select('id, ad').order('ad').then(({ data }) => setSemtler(data ?? [])) }, [])
  const kaydet = async () => {
    setHata('')
    const tel = f.telefon.replace(/\D/g, '').replace(/^90(?=\d{10}$)/, '').replace(/^(?=[1-9]\d{9}$)/, '0')
    if (!f.ad.trim()) return setHata('Ad gerekli.')
    if (tel && !/^0\d{10}$/.test(tel)) return setHata('Telefon 11 haneli olmalı (0 ile başlayan).')
    const { data: m, error } = await sb.from('musteri').insert({ ad: f.ad.trim().toLocaleUpperCase('tr-TR'), soyad: f.soyad.trim().toLocaleUpperCase('tr-TR') || null, cari_verilir: false }).select('id').single()
    if (error) return setHata(hataMetni(error))
    const islemler = [sb.from('adres').insert({ musteri_id: m.id, metin: f.metin || null, tarif: f.tarif || null, semt_id: Number(f.semt_id) || null, varsayilan: true })]
    if (tel) islemler.push(sb.from('musteri_telefon').insert({ numara: tel, musteri_id: m.id, ana: true }))
    const sonuc = await Promise.all(islemler)
    const h = sonuc.find((x) => x.error)?.error
    if (h) return setHata(hataMetni(h))
    acildi(m.id)
  }
  const alan = (k: keyof typeof f, etiket: string, ek?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="alan">{etiket}<input className="giris-kutu" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...ek} /></label>
  )
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yeni müşteri">
        <h2 style={{ fontSize: 18 }}>Yeni müşteri</h2>
        <div style={{ display: 'flex', gap: 8 }}>{alan('ad', 'Ad', { autoFocus: true })}{alan('soyad', 'Soyad')}</div>
        {alan('telefon', 'Telefon', { inputMode: 'tel' })}
        <label className="alan">Semt
          <select className="giris-kutu" value={f.semt_id} onChange={(e) => setF({ ...f, semt_id: e.target.value })}>
            <option value="">— seçin —</option>{semtler.map((s) => <option key={s.id} value={s.id}>{s.ad}</option>)}
          </select>
        </label>
        {alan('metin', 'Adres')}{alan('tarif', 'Tarif')}
        <span className="soluk kucuk">Yeni müşteri "cari verilmez" olarak açılır. Veresiye izni müşteri kartından verilir.</span>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button><button className="dugme ana" onClick={kaydet}>Kaydet ve aç</button>
        </div>
      </div>
    </div>
  )
}
