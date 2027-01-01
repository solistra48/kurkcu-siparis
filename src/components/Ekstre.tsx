import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni } from '../lib/format'
import { arizaliYaz, BEKLEYEN, cariDagit, gunu, MAVA_YIL, satirTutar, seritle, type Baglanti, type ESatir, type MavaOzet } from '../lib/ekstre'
import Kullanim from './Kullanim'
import { odemePuani } from '../lib/odemePuani'
import { bugunIst } from '../lib/depoKuyruk'
import './ekstre.css'

const para = (n: number) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const gun = (s: ESatir) => gunu(s).split('-').reverse().join('.')
const ODEME: Record<string, [string, string]> = { nakit: ['NAKİT', 'cash'], havale: ['BANKA', 'bank'], kart: ['KREDİ KARTI', 'card'], cek: ['ÇEK / SENET', 'other'], indirim: ['İNDİRİM', 'other'], iade: ['NAKİT İADE', 'other'] }
const RENK: Record<string, string> = { cash: '#5fa8e8', bank: '#f5a04a', card: '#b48ce6', other: '#9aa7b3' }
const tur = (s: ESatir | undefined) => (s?.odeme ? ODEME[s.odeme]?.[1] ?? 'other' : 'other')
// Birden çok adresi olan müşteride her adresin kendi rengi olur; sıra listedeki ilk görünüşe göredir
const ADRES_RENK = ['#1f6fb5', '#c2570c', '#15803d', '#9333ea', '#be185d', '#0f766e', '#a16207', '#4b5563']
const adresYaz = (s: ESatir) => [s.adres?.tip, s.adres?.metin].filter(Boolean).join(' · ') || 'Adres yazılmamış'
const urunYaz = (l: ESatir[]) => {
  const t = new Map<string, number>()
  for (const s of l) for (const u of s.satirlar ?? []) t.set(u.ad, (t.get(u.ad) ?? 0) + Number(u.adet))
  return [...t].map(([ad, n]) => `${n.toLocaleString('tr-TR')} × ${ad}`).join(', ')
}
const SERIT = 6, EN_COK_SERIT = 10
// "sisman 12kg" = "12 KG LPG ŞİŞMAN TÜP"
const sade = (v: string) => v.toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[h] ?? h).replace(/(\d)\s+(?=[a-z])/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim()

function Cizgiler({ i, l, serit, satirlar }: { i: number; l: Baglanti[]; serit: number; satirlar: ESatir[] }) {
  const ic = 10 + serit * SERIT
  return <>{l.map((g) => {
    const sol = 4 + (serit - 1 - g.serit) * SERIT, renk = RENK[tur(satirlar[g.tahsilat])], t = satirlar[g.tahsilat], odeyen = i === g.tahsilat
    return (
      <span key={g.tahsilat}>
        <span className="e-cizgi" style={{ left: sol, background: renk, top: i === g.ust ? '50%' : -1, bottom: i === g.alt ? 'calc(50% - 1px)' : -1 }} />
        {(odeyen || g.satislar.has(i)) && <span className="e-kol" style={{ left: sol, width: ic - sol - 3, background: renk }}
          title={odeyen ? `${gun(t)} tahsilat ${para(t.alacak)} → ${g.satislar.size} sipariş kapattı` : `${gun(t)} tarihli ${para(t.alacak)} TL tahsilattan ${para(g.satislar.get(i)! / 100)} TL ile kapandı`} />}
      </span>
    )
  })}</>
}

function Ayrinti({ s, ara }: { s: ESatir; ara: string[] }) {
  if (s.mava && s.aciklama === BEKLEYEN) return <div className="e-mesaj">31.12.2026 bakiyesine göre alınmış, ama tahsilat listesi henüz yüklenmediği için tarihi ve ödeme şekli belli olmayan toplam.</div>
  if (s.mava && !s.satirlar?.length) return <div className="e-mesaj">MAVA'dan aktarıldı · fiş {s.fis ?? '—'} · {gun(s)}{s.islem === 'Tahsilat' ? '. Ödeme şekli henüz yüklenmedi.' : s.islem === 'Sipariş' ? '. Ürün bilgisi yok.' : `. ${s.aciklama ?? ''}`}</div>
  if (s.islem === 'Sipariş') return (
    <>
      {s.kisi && <div className="e-teslim">Teslim eden: {s.kisi}</div>}
      {s.adres && <div className="e-teslim">Adres: {adresYaz(s)}</div>}
      <table className="e-ic-tablo">
        <thead><tr>{['KOD', 'ÜRÜN', 'ADET', 'BİRİM FİYAT', 'TUTAR'].map((b) => <td key={b}>{b}</td>)}</tr></thead>
        <tbody>
          {(s.satirlar ?? []).map((u, i) => <tr key={i} className={ara.length && ara.every((k) => sade(u.ad).includes(k)) ? 'e-ic-bulundu' : ''}><td>{u.kod ?? '—'}</td><td>{u.ad}{Number(u.arizali) > 0 && <b className="e-arizali"> · {Number(u.arizali)} arızalı değişim</b>}</td><td>{Number(u.adet).toLocaleString('tr-TR')}</td><td>{para(u.fiyat)}</td><td>{para(satirTutar(u))}</td></tr>)}
          <tr className="e-ic-toplam"><td colSpan={4}>TOPLAM</td><td>{para(s.borc)}</td></tr>
        </tbody>
      </table>
    </>
  )
  if (s.islem === 'Tahsilat') return (
    <table className="e-ic-tablo">
      <thead><tr>{['TAHSİLAT YAPAN', 'ÖDEME', 'BANKA / KART', 'AÇIKLAMA', 'TUTAR'].map((b) => <td key={b}>{b}</td>)}</tr></thead>
      <tbody><tr><td>{s.kisi ?? '—'}</td><td>{s.odeme ? ODEME[s.odeme]?.[0] ?? s.odeme : '—'}</td><td>{s.banka ?? '—'}</td><td>{s.aciklama ?? '—'}</td><td>{para(Number(s.alacak) || Number(s.borc))}</td></tr></tbody>
    </table>
  )
  return <div className="e-mesaj">{s.aciklama}</div>
}

// Ekranın alt yarısında açılan müşteri ekstresi; üst kenarından sürüklenerek büyütülür
export default function Ekstre({ musteri, telefon, kapat }: { musteri: { id: number; ad: string | null; soyad: string | null }; telefon?: string | null; kapat: () => void }) {
  const [v, setV] = useState<{ id: number; toplam: number; adres_sayisi?: number; mava_ozet?: MavaOzet | null; satirlar: ESatir[] } | null>(null)
  const [yilAcik, setYilAcik] = useState(false)
  const [adet, setAdet] = useState(300)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [secili, setSecili] = useState<number | null>(null)
  const [acik, setAcik] = useState<number | null>(null)
  const [ara, setAra] = useState('')
  const [yer, setYer] = useState(0)
  const [adres, setAdres] = useState<number | null>(null)
  const [boy, setBoy] = useState(() => { try { return Math.min(92, Math.max(25, Number(localStorage.getItem('ekstre_boy')) || 50)) } catch { return 50 } })
  const govde = useRef<HTMLDivElement>(null)
  const istek = useRef(0)
  const yukle = useCallback(async (n: number) => {
    const no = ++istek.current
    setBekle(true); setHata('')
    const { data, error } = await sb.rpc('musteri_ekstre_ayrinti', { p_musteri: musteri.id, p_adet: n })
    if (no !== istek.current) return // bu arada başka müşteri açıldı
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setV({ id: musteri.id, toplam: 0, satirlar: [], ...(data as object | null) })
  }, [musteri.id])
  useEffect(() => { setV(null); setAdet(300); setSecili(null); setAcik(null); setAra(''); setAdres(null); setYilAcik(false); void yukle(300) }, [yukle])
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape' && ![...document.querySelectorAll('.pencere-arka')].some((p) => !p.querySelector('.ekstre'))) kapat() }
    addEventListener('keydown', t); return () => removeEventListener('keydown', t)
  }, [kapat])
  const satirlar = useMemo(() => (v?.id === musteri.id ? v.satirlar : []), [v, musteri.id])
  const adresler = useMemo(() => {
    const m = new Map<number, { id: number; ad: string; renk: string; l: ESatir[] }>()
    if (Number(v?.adres_sayisi) > 1) for (const s of satirlar) if (s.adres_id != null) {
      const a = m.get(s.adres_id)
      if (a) a.l.push(s); else m.set(s.adres_id, { id: s.adres_id, ad: adresYaz(s), renk: ADRES_RENK[m.size % ADRES_RENK.length], l: [s] })
    }
    return m
  }, [satirlar, v?.adres_sayisi])
  const adresli = adresler.size > 0, secilen = adres == null ? undefined : adresler.get(adres)
  const kelime = useMemo(() => sade(ara).split(' ').filter(Boolean), [ara])
  const ilkMava = useMemo(() => satirlar.findIndex((s) => s.mava), [satirlar]), yil = yilAcik || kelime.length > 0 // arama 2026'nın içinde de arar
  const { kalan, odeyen, baglar, serit } = useMemo(() => {
    const d = cariDagit(satirlar), gor = (i: number) => yil || !satirlar[i].mava // 2026 kapalıyken oraya giden çizgiler çizilmez
    const s = seritle(new Map([...d.bag].filter(([t, m]) => gor(t) && [...m.keys()].every(gor)))), odeyen = new Map<number, number[]>()
    for (const [t, m] of d.bag) for (const i of m.keys()) odeyen.set(i, [...(odeyen.get(i) ?? []), t])
    const gorunen = s.l.filter((g) => g.serit < EN_COK_SERIT), baglar: Baglanti[][] = satirlar.map(() => [])
    for (const g of gorunen) for (let i = g.ust; i <= g.alt; i++) baglar[i].push(g)
    return { kalan: d.kalan, odeyen, baglar, serit: Math.min(s.serit, EN_COK_SERIT) }
  }, [satirlar, yil])
  // Son 300 hareketten hesaplanır; "daha eski hareketleri göster" puanı değiştirmez
  const puan = useMemo(() => odemePuani(satirlar.slice(0, 300), bugunIst()), [satirlar])
  const bulunan = useMemo(() => (kelime.length ? satirlar.flatMap((s, i) => {
    if (secilen && s.adres_id !== secilen.id) return []
    const metin = [(s.satirlar ?? []).map((u) => u.ad), s.not, s.aciklama, arizaliYaz(s)].flat().map((x) => sade(x ?? ''))
    return metin.some((m) => kelime.every((k) => m.includes(k))) ? [i] : []
  }) : []), [kelime, satirlar, secilen])
  useEffect(() => { setYer(0) }, [kelime, secilen])
  const git = (n: number) => { if (!bulunan.length) return; const y = (n + bulunan.length) % bulunan.length; setYer(y); setSecili(satirlar[bulunan[y]].no); govde.current?.querySelector(`[data-i="${bulunan[y]}"]`)?.scrollIntoView({ block: 'center' }) }
  const surukle = (e: React.PointerEvent) => {
    e.preventDefault()
    const t = (o: PointerEvent) => setBoy(Math.min(92, Math.max(25, ((innerHeight - o.clientY) / innerHeight) * 100)))
    const b = () => { removeEventListener('pointermove', t); removeEventListener('pointerup', b) }
    addEventListener('pointermove', t); addEventListener('pointerup', b)
  }
  useEffect(() => { try { localStorage.setItem('ekstre_boy', String(Math.round(boy))) } catch { /* */ } }, [boy])
  const bakiye = satirlar[0] ? Number(satirlar[0].bakiye) : 0
  const bos = v && !satirlar.length
  return (
    <section className="ekstre" style={{ height: `${boy}vh` }} aria-label="Müşteri ekstresi">
      <div className="e-tut" onPointerDown={surukle} title="Yukarı sürükleyerek büyütün" />
      <div className="e-ust">
        <div className="e-kim"><span className="e-baslik">MÜŞTERİ EKSTRESİ</span><span className="e-ad">{adSoyad(musteri)}{telefon ? ` · ${telefon}` : ''}</span>
          {v && <span className="e-rozet">{v.toplam.toLocaleString('tr-TR')} hareket · Son işlem üstte</span>}</div>
        {satirlar.length > 0 && <div className="e-puan">
          {puan ? <div className="e-puan-ic" title={puan.ozet || undefined}><span>ÖDEME PUANI</span><b style={{ background: puan.renk }}>{puan.puan}</b><strong>{puan.ad}</strong></div>
            : <span className="e-puan-yok">ÖDEME PUANI: yeterli hareket yok</span>}
        </div>}
        <div className="e-ara">
          <input value={ara} placeholder="Ürün ara…" aria-label="Ekstrede ara" className={kelime.length && !bulunan.length ? 'yok' : ''} title="Enter: sonraki · Shift+Enter: önceki · Esc: temizle" onChange={(e) => setAra(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); git(yer + (secili == null ? 0 : e.shiftKey ? -1 : 1)) } if (e.key === 'Escape' && ara) { e.stopPropagation(); setAra('') } }} />
          {kelime.length > 0 && <span className="e-sayi">{bulunan.length ? `${yer + 1}/${bulunan.length}` : 'yok'}</span>}
          <button disabled={!bulunan.length} title="Önceki (daha yeni)" onClick={() => git(yer - 1)}>▲</button><button disabled={!bulunan.length} title="Sonraki (daha eski)" onClick={() => git(yer + 1)}>▼</button>
        </div>
        <button className="e-yenile" disabled={bekle} onClick={() => yukle(adet)}>{bekle ? 'Yükleniyor…' : '↻ Yenile'}</button>
        <button className="e-kapat" aria-label="Ekstreyi kapat" onClick={kapat}>✕</button>
      </div>
      <div className={`e-bakiye ${bakiye > 0.005 ? 'borc' : ''}`}>{satirlar.length > 0 && <Kullanim satirlar={satirlar} sinif="e-kullanim" />}<span>BAKİYE :</span><strong className={bakiye < -0.005 ? 'alacak' : ''}>{v ? `${para(Math.abs(bakiye))} TL (${bakiye > 0.005 ? 'BORÇ' : bakiye < -0.005 ? 'ALACAK' : 'SIFIR'})` : '—'}</strong></div>
      {adresli && <div className="e-adresler">
        <button className={secilen ? '' : 'acik'} aria-pressed={!secilen} onClick={() => setAdres(null)}>Tüm adresler</button>
        {[...adresler.values()].map((a) => <button key={a.id} className={secilen === a ? 'acik' : ''} aria-pressed={secilen === a} title={a.ad} onClick={() => setAdres(secilen === a ? null : a.id)}><i style={{ background: a.renk }} /><span>{a.ad}</span><b>{a.l.length}</b></button>)}
        {secilen && <p><b>Bu adrese giden:</b> {urunYaz(secilen.l) || '—'} · <b>{para(secilen.l.reduce((t, s) => t + Number(s.borc), 0))} TL</b></p>}
      </div>}
      <div className="e-govde" ref={govde}>
        {hata && <div className="e-mesaj hata">{hata}</div>}
        {!v && !hata && <div className="e-mesaj">Ekstre yükleniyor…</div>}
        {bos && <div className="e-mesaj">Bu müşteriye ait ekstre hareketi yok.</div>}
        {satirlar.length > 0 && (
          <table className={`e-tablo ${adresli ? 'e-adresli' : ''}`}>
            <thead><tr>{['TARİH', 'İŞLEM', ...(adresli ? ['ADRES / ÜRÜN'] : []), 'ÜRÜN NOTU', 'TESLİM EDEN', 'AÇIKLAMA', 'BORÇ', 'ALACAK', 'BAKİYE'].map((b) => <td key={b}>{b}</td>)}</tr></thead>
            <tbody>{satirlar.flatMap((s, i) => {
              if (secilen && s.adres_id !== secilen.id) return []
              const o = v?.mava_ozet, baslik = i === ilkMava ? [
                <tr key="yil" className="e-yil" tabIndex={0} aria-expanded={yil} onClick={() => setYilAcik(!yilAcik)} onKeyDown={(e) => { if (e.key === 'Enter') setYilAcik(!yilAcik) }}>
                  <td colSpan={adresli ? 6 : 5}><i>{yil ? '▼' : '▶'}</i><b>{MAVA_YIL}</b>{o && <span>{o.adet.toLocaleString('tr-TR')} hareket</span>}<em>{yil ? 'kapatmak için tıklayın' : 'hareketleri görmek için tıklayın'}</em></td>
                  <td className="e-para">{o ? para(o.borc) : ''}</td><td className="e-para">{o ? para(o.alacak) : ''}</td><td className="e-para">{para(Math.abs(s.bakiye))} ({Number(s.bakiye) < -0.005 ? 'A' : 'B'})</td>
                </tr>] : []
              if (s.mava && !yil) return baslik
              const yerAdres = s.adres_id != null ? adresler.get(s.adres_id) : undefined
              const acikKalan = kalan.get(i), satis = acikKalan != null, kapandi = satis && acikKalan === 0, odeyenler = (odeyen.get(i) ?? []).map((t) => satirlar[t])
              const ayniGun = kapandi && odeyenler.length > 0 && odeyenler.every((t) => gunu(t) === gunu(s)), bulundu = bulunan.includes(i)
              const yontemler = [...new Set(odeyenler.map((t) => (t.odeme ? ODEME[t.odeme]?.[0] : undefined)).filter(Boolean))]
              const odeme = s.islem === 'Tahsilat' && s.odeme ? ODEME[s.odeme] ?? [s.odeme.toLocaleUpperCase('tr-TR'), 'other'] : null
              const sinif = [kapandi ? 'e-odendi' : satis ? 'e-cari' : s.islem === 'Tahsilat' ? 'e-tahsilat' : '', i === 0 ? 'e-son' : '', bulundu ? 'e-bulundu' : '', secili === s.no ? 'e-secili' : ''].join(' ')
              return [
                ...baslik,
                <tr key={s.no} data-i={i} className={sinif} tabIndex={0} aria-expanded={acik === s.no} title="Belge içeriğini aç / kapat"
                  onClick={() => { setSecili(s.no); setAcik((a) => (a === s.no ? null : s.no)) }} onKeyDown={(e) => { if (e.key === 'Enter') { setSecili(s.no); setAcik((a) => (a === s.no ? null : s.no)) } }}>
                  <td>{gun(s)}</td><td>{s.islem}</td>
                  {adresli && <td className="e-adres">{yerAdres ? <><span title={yerAdres.ad}><i style={{ background: yerAdres.renk }} />{yerAdres.ad}</span><b>{urunYaz([s])}</b></> : s.mava && s.islem === 'Sipariş' ? <><em>2026 kaydı, adres yok</em>{!!s.satirlar?.length && <b>{urunYaz([s])}</b>}</> : '—'}</td>}
                  <td>{s.islem === 'Tahsilat' ? s.kisi ?? '—' : s.not ?? (s.mava && !adresli && urunYaz([s]) || '—')}</td><td className="e-kisi">{s.islem === 'Sipariş' ? s.kisi ?? '—' : '—'}</td>
                  <td className="e-aciklama" style={serit && !secilen ? { paddingLeft: 10 + serit * SERIT } : undefined}>
                    {!secilen && <Cizgiler i={i} l={baglar[i]} serit={serit} satirlar={satirlar} />}
                    {ayniGun ? <span className={`e-etiket e-${tur(odeyenler[0])}`}>{yontemler.length ? `${yontemler.join(' + ')} ÖDENDİ` : 'ÖDENDİ'}</span>
                      : kapandi ? <span className="e-etiket e-cari-odendi">CARİ ÖDENDİ</span>
                        : satis ? <span className="e-etiket e-cari-acik">{acikKalan < Math.round(s.borc * 100) ? `CARİ · kalan ${para(acikKalan / 100)}` : 'CARİ'}</span>
                          : odeme ? <span className={`e-etiket e-${odeme[1]}`}>{odeme[0]}{s.banka && odeme[1] !== 'cash' ? ` · ${s.banka.toLocaleUpperCase('tr-TR')}` : ''}</span> : null}
                    {s.aciklama ?? (satis || odeme ? '' : '—')}
                    {arizaliYaz(s) && <b className="e-arizali"> {arizaliYaz(s)}</b>}
                  </td>
                  <td className="e-para">{Number(s.borc) ? para(s.borc) : '—'}</td><td className="e-para">{Number(s.alacak) ? para(s.alacak) : '—'}</td>
                  <td className="e-para">{para(Math.abs(s.bakiye))} ({Number(s.bakiye) < -0.005 ? 'A' : 'B'})</td>
                </tr>,
                ...(acik === s.no ? [<tr key={`a${s.no}`} className="e-ayrinti"><td colSpan={adresli ? 9 : 8}><Ayrinti s={s} ara={kelime} /></td></tr>] : []),
              ]
            })}</tbody>
          </table>
        )}
        {v && satirlar.length < v.toplam && <button className="e-daha" disabled={bekle} onClick={() => { const n = adet * 4; setAdet(n); void yukle(n) }}>Daha eski hareketleri göster ({(v.toplam - satirlar.length).toLocaleString('tr-TR')} tane daha)</button>}
      </div>
    </section>
  )
}
