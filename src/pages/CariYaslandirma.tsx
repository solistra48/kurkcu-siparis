import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, aramaMetni, hataMetni, telefonGoster } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { tabloYazdir } from '../lib/borclu'
import type { ESatir } from '../lib/ekstre'
import { yaslandir, type Kalem, type YSatir, type YUrun } from '../lib/cariYas'
import './klasik.css'
import './musteriEkstresi.css'
import './cariYas.css'

type Musteri = { id: number; ad: string | null; soyad: string | null; telefon: string | null; semt: string | null }
const para = (n: number) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const bak = (n: number) => `${para(Math.abs(n))} (${n < -0.005 ? 'A' : 'B'})`
const gunYaz = (g: string) => g.slice(0, 10).split('-').reverse().join('.')
const buyuk = (v: string) => v.trim().toLocaleUpperCase('tr-TR')
const satirYaz = (l: YSatir['satir']) => l.map((u) => `${u.adet.toLocaleString('tr-TR')} × ${u.ad} × ${para(u.birim)}`).join(', ')
const kalemYaz = (l: Kalem[]) => l.map((u) => `${u.adet.toLocaleString('tr-TR')} × ${u.ad}`).join(', ')
// Ürün düzeltmeleri cariye değil, yalnız bu bilgisayara yazılır
const YER = 'cari_yas_urun'
type Elle = Record<string, Record<string, Kalem[]>>
const elleOku = (): Elle => { try { return JSON.parse(localStorage.getItem(YER) ?? '{}') as Elle } catch { return {} } }

function UrunDuzelt({ s, urunler, kaydet, kapat }: { s: YSatir; urunler: YUrun[]; kaydet: (l: Kalem[]) => void; kapat: () => void }) {
  const [l, setL] = useState<{ ad: string; adet: string }[]>(s.urunler.length ? s.urunler.map((x) => ({ ad: x.ad, adet: String(x.adet) })) : [{ ad: '', adet: '1' }])
  const yaz = (i: number, y: Partial<{ ad: string; adet: string }>) => setL((x) => x.map((k, n) => (n === i ? { ...k, ...y } : k)))
  const temiz = l.map((x) => ({ ad: x.ad, adet: Number(x.adet.replace(',', '.')) })).filter((x) => x.ad && x.adet > 0)
  useEffect(() => { const t = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); kapat() } }; addEventListener('keydown', t, true); return () => removeEventListener('keydown', t, true) }, [kapat])
  return (
    <div className="pencere-arka me-arka" onClick={(e) => { if (e.target === e.currentTarget) kapat() }}>
      <div className="me-pencere dar" role="dialog" aria-modal="true" aria-label="Satılan ürün">
        <header><span>Satılan ürün<small>{gunYaz(s.tarih)}{s.fis ? ` · Fiş ${s.fis}` : ''} · {para(s.borc)} TL</small></span><button onClick={kapat}>Kapat</button></header>
        <div className="me-ic">
          {l.map((x, i) => <div className="cy-kalem" key={i}>
            <select className="k-kutu" autoFocus={i === 0} aria-label="Ürün" value={x.ad} onChange={(e) => yaz(i, { ad: e.target.value })}><option value="">Ürün seçin</option>{urunler.map((u) => <option key={u.ad} value={u.ad}>{u.ad} · {para(u.normal)}</option>)}</select>
            <input className="k-kutu" aria-label="Adet" inputMode="decimal" value={x.adet} onChange={(e) => yaz(i, { adet: e.target.value })} />
          </div>)}
          <div className="cy-alt">
            <button className="k-btn mavi" onClick={() => setL((x) => [...x, { ad: '', adet: '1' }])}>+ Ürün</button>
            <button className="k-btn kirmizi" disabled={!temiz.length} onClick={() => kaydet(temiz)}>Tamam</button>
            {s.elle && <button className="k-btn" onClick={() => kaydet([])}>Düzeltmeyi kaldır</button>}
          </div>
          <p>Yalnız bu sayfadaki hesabı değiştirir; müşterinin carisine dokunmaz.</p>
        </div>
      </div>
    </div>
  )
}

// Bakiyenin en son sıfırlandığı günden bugüne; bütün alışlar bugünkü normal fiyatla. Cariye hiçbir şey yazmaz.
export default function CariYaslandirma() {
  const [q, setQ] = useState('')
  const [musteri, setMusteri] = useState<Musteri | null>(null)
  const [sonuc, setSonuc] = useState<Musteri[] | null>(null)
  const [isaret, setIsaret] = useState(0)
  const [veri, setVeri] = useState<{ satirlar: ESatir[]; urunler: YUrun[] } | null>(null)
  const [hata, setHata] = useState('')
  const [elle, setElle] = useState<Elle>(elleOku)
  const [duzelt, setDuzelt] = useState<YSatir | null>(null)
  const istek = useRef(0)
  const kapat = useCallback(() => setDuzelt(null), [])

  useEffect(() => {
    if (musteri || q.trim().length < 2) { setSonuc(null); return }
    let iptal = false
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(q) }).then(({ data, error }) => {
      if (iptal) return
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setSonuc((data ?? []) as Musteri[]); setIsaret(0) }
    }), 300)
    return () => { iptal = true; clearTimeout(t) }
  }, [q, musteri])
  const ad = musteri ? buyuk(adSoyad(musteri)) : ''
  const sec = (m: Musteri) => { setMusteri(m); setQ([m.telefon, buyuk(adSoyad(m))].filter(Boolean).join(' - ')); setSonuc(null) }

  const yukle = useCallback(async () => {
    const no = ++istek.current
    setVeri(null); setHata(''); setDuzelt(null)
    if (!musteri) return
    try {
      const [e, u] = await Promise.all([sb.rpc('musteri_ekstre_ayrinti', { p_musteri: musteri.id, p_adet: 1_000_000 }), sb.from('urun').select('ad, normal_fiyat').order('grup_id').order('sira')])
      if (no !== istek.current) return
      if (e.error) throw e.error
      if (u.error) throw u.error
      if (!e.data) { setHata('Bu müşterinin ekstresini görme yetkiniz yok.'); return }
      setVeri({ satirlar: (e.data as { satirlar: ESatir[] }).satirlar, urunler: (u.data ?? []).filter((x) => x.normal_fiyat != null).map((x) => ({ ad: x.ad as string, normal: Number(x.normal_fiyat) })) })
    } catch (e) { if (no === istek.current) { hataKaydet(e); setHata(hataMetni(e)) } }
  }, [musteri])
  useEffect(() => { void yukle() }, [yukle])
  const ara = () => { if (musteri) void yukle(); else if (sonuc?.[isaret]) sec(sonuc[isaret]); else setHata('Müşterinin adını ya da telefonunu yazıp listeden seçin.') }
  const tus = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); ara() }
    else if (e.key === 'Escape') setSonuc(null)
    else if (sonuc?.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setIsaret((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + sonuc.length) % sonuc.length) }
  }

  const y = useMemo(() => (veri && musteri ? yaslandir(veri.satirlar, new Map(veri.urunler.map((u) => [u.ad, u])), elle[musteri.id] ?? {}, bugunIst()) : null), [veri, musteri, elle])
  const kaydet = (l: Kalem[]) => {
    if (!musteri || !duzelt) return
    const m = { ...elle[musteri.id] }
    if (l.length) m[duzelt.anahtar] = l; else delete m[duzelt.anahtar]
    const yeni = { ...elle, [musteri.id]: m }
    setElle(yeni); setDuzelt(null)
    try { localStorage.setItem(YER, JSON.stringify(yeni)) } catch { /* kayıt yeri kapalıysa düzeltme sayfa açıkken geçerli */ }
  }
  // Çıktıda kayıtlı tutar ve fark yoktur. Tutarların yeniden hesaplandığı başlıkta yazar: müşteri bunu asıl ekstre sanmamalı
  const yazdir = () => {
    if (!y) return
    const s = [y.tahmini && `${y.tahmini} satırın ürünü tutardan tahmin edildi.`, y.bilinmeyen && `${y.bilinmeyen} satırın ürünü bilinmiyor, eski tutarıyla yazılacak.`].filter(Boolean)
    if (s.length && !confirm(`${s.join('\n')}\n\nYine de yazdırılsın mı?`)) return
    let bakiye = 0
    const satirlar = y.satirlar.flatMap((x) => {
      const l = x.satir.length ? x.satir.map((u) => [u.ad, u.adet.toLocaleString('tr-TR'), para(u.birim), u.adet * u.birim] as const) : [[kalemYaz(x.urunler) || x.aciklama, '', '', x.guncel] as const]
      return l.map(([urun, adet, birim, tutar], i) => {
        const alacak = i ? 0 : x.alacak
        bakiye = i === l.length - 1 ? x.bakiye : bakiye + tutar - alacak
        return [i ? '' : gunYaz(x.tarih), i ? '' : x.islem, i ? '' : x.fis ?? '', urun, adet, birim, tutar ? para(tutar) : '', alacak ? para(alacak) : '', bak(bakiye)]
      })
    })
    tabloYazdir(`${ad} · Güncel Fiyatlı Hesap Dökümü (${gunYaz(bugunIst())} liste fiyatlarıyla yeniden hesaplanmıştır)`, ['TARİH', 'İŞLEM', 'FİŞ NO', 'ÜRÜN / AÇIKLAMA', 'ADET', 'GÜNCEL BİRİM FİYAT', 'GÜNCEL TUTAR', 'ALACAK', 'BAKİYE'], satirlar,
      ['TOPLAM', '', '', '', '', '', para(y.satirlar.reduce((t, x) => t + x.guncel, 0)), para(y.satirlar.reduce((t, x) => t + x.alacak, 0)), bak(y.guncel)], [4, 5, 6, 7, 8])
  }

  return (
    <main className="klasik k-tam k-yonetim">
      <div className="k-baslik">Cari Yaşlandırma</div>
      <div className="k-arac k-tek">
        <div className="ms-ara me-ara">
          <input className="k-kutu" autoFocus placeholder="Müşteri Ara" aria-label="Müşteri ara" value={q} onFocus={(e) => e.target.select()} onChange={(e) => { setHata(''); setMusteri(null); setQ(e.target.value) }} onKeyDown={tus} />
          {sonuc && !musteri && <div className="ms-sonuc" role="listbox">
            {sonuc.map((m, i) => <button key={m.id} type="button" role="option" aria-selected={i === isaret} className={i === isaret ? 'acik' : ''} onMouseEnter={() => setIsaret(i)} onClick={() => sec(m)}><b>{buyuk(adSoyad(m))}</b><span>{[telefonGoster(m.telefon), m.semt].filter(Boolean).join(' · ')}</span></button>)}
            {!sonuc.length && <p>Müşteri bulunamadı.</p>}
          </div>}
        </div>
        <button className="k-btn kirmizi" onClick={ara}>Ara</button>
        <div className="me-disa"><button disabled={!y?.satirlar.length} onClick={yazdir}>Yazdır</button></div>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      {y && y.satirlar.length > 0 && <div className="cy-ozet">
        <p>{y.hicSifirlanmadi ? `Bakiye hiç sıfırlanmamış; ilk kayıttan (${gunYaz(y.baslangic!)}) beri` : `Bakiye sıfırlandıktan sonraki ilk hareket: ${gunYaz(y.baslangic!)}`}
          {(y.tahmini > 0 || y.bilinmeyen > 0) && <span className="cy-uyari cy-gizli">{[y.tahmini && `${y.tahmini} satışın ürünü tahmini`, y.bilinmeyen && `${y.bilinmeyen} satışın ürünü bilinmiyor`].filter(Boolean).join(', ')}. Düzeltmek için ürüne tıklayın.</span>}</p>
        <div className="cy-kose cy-gizli"><div><span>Kayıtlı bakiye</span><b>{bak(y.kayitli)}</b></div><div><span>Güncel fiyatla</span><b>{bak(y.guncel)}</b></div><div className="fark"><span>Fiyat farkı</span><b>{para(y.fark)}</b></div></div>
      </div>}
      <div className="k-liste ms-liste">
        <table className="k-tablo k-mava me-tablo cy-tablo">
          <colgroup>{[8, 7, 7, 30, 5].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}<col className="cy-gizli" /><col /><col /><col /></colgroup>
          <thead><tr><th>TARİH</th><th>İŞLEM</th><th>FİŞ NO</th><th>ÜRÜN / AÇIKLAMA</th><th>GÜN</th><th className="cy-gizli">KAYITLI TUTAR</th><th>GÜNCEL TUTAR</th><th>ALACAK</th><th>GÜNCEL BAKİYE</th></tr></thead>
          <tbody>
            {y?.satirlar.map((x) => <tr key={x.no}>
              <td>{gunYaz(x.tarih)}</td><td>{x.islem}</td><td>{x.fis}</td>
              <td>{x.duzeltilir ? <button className="cy-urun" title="Ürünü düzelt" onClick={() => setDuzelt(x)}>{satirYaz(x.satir) || 'Ürün seçin'}<span className={`cy-et cy-gizli ${x.elle ? 'elle' : x.tahmini ? '' : 'yok'}`}>{x.elle ? 'düzeltildi' : x.tahmini ? 'tahmini' : 'bilinmiyor'}</span></button> : satirYaz(x.satir) || x.aciklama}</td>
              <td className="sag">{x.gun}</td><td className="sag cy-gizli">{x.borc ? para(x.borc) : ''}</td>
              <td className="sag">{x.guncel ? para(x.guncel) : ''}</td><td className="sag">{x.alacak ? para(x.alacak) : ''}</td><td className="sag">{bak(x.bakiye)}</td>
            </tr>)}
            {!y?.satirlar.length && <tr><td colSpan={9} style={{ textAlign: 'center' }}>{!musteri ? 'Müşteri seçin' : y ? 'Bu müşterinin açık borcu yok' : hata ? 'Liste alınamadı' : 'Yükleniyor…'}</td></tr>}
          </tbody>
        </table>
      </div>
      {duzelt && veri && <UrunDuzelt key={duzelt.no} s={duzelt} urunler={veri.urunler} kaydet={kaydet} kapat={kapat} />}
    </main>
  )
}
