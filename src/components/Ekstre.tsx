import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni } from '../lib/format'
import { cariDagit, gunu, seritle, type Baglanti, type ESatir } from '../lib/ekstre'
import { odemePuani } from '../lib/odemePuani'
import { bugunIst } from '../lib/depoKuyruk'
import './ekstre.css'

const para = (n: number) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const gun = (s: ESatir) => gunu(s).split('-').reverse().join('.')
const ODEME: Record<string, [string, string]> = { nakit: ['NAKİT', 'cash'], havale: ['BANKA', 'bank'], kart: ['KREDİ KARTI', 'card'], cek: ['ÇEK / SENET', 'other'], indirim: ['İNDİRİM', 'other'] }
const RENK: Record<string, string> = { cash: '#5fa8e8', bank: '#f5a04a', card: '#b48ce6', other: '#9aa7b3' }
const tur = (s: ESatir | undefined) => (s?.odeme ? ODEME[s.odeme]?.[1] ?? 'other' : 'other')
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
  if (s.mava) return <div className="e-mesaj">MAVA'dan aktarıldı · fiş {s.fis ?? '—'} · {gun(s)}{s.islem === 'Sipariş' ? ` ${s.tarih.slice(11, 16)}. Ürün ve teslim eden bilgisi aktarılan dosyada yok.` : '. Ödeme şekli aktarılan dosyada yok.'}</div>
  if (s.islem === 'Sipariş') return (
    <>
      {s.kisi && <div className="e-teslim">Teslim eden: {s.kisi}</div>}
      <table className="e-ic-tablo">
        <thead><tr>{['KOD', 'ÜRÜN', 'ADET', 'BİRİM FİYAT', 'TUTAR'].map((b) => <td key={b}>{b}</td>)}</tr></thead>
        <tbody>
          {(s.satirlar ?? []).map((u, i) => <tr key={i} className={ara.length && ara.every((k) => sade(u.ad).includes(k)) ? 'e-ic-bulundu' : ''}><td>{u.kod ?? '—'}</td><td>{u.ad}</td><td>{Number(u.adet).toLocaleString('tr-TR')}</td><td>{para(u.fiyat)}</td><td>{para(Number(u.adet) * Number(u.fiyat))}</td></tr>)}
          <tr className="e-ic-toplam"><td colSpan={4}>TOPLAM</td><td>{para(s.borc)}</td></tr>
        </tbody>
      </table>
    </>
  )
  if (s.islem === 'Tahsilat') return (
    <table className="e-ic-tablo">
      <thead><tr>{['TAHSİLAT YAPAN', 'ÖDEME', 'BANKA / KART', 'AÇIKLAMA', 'TUTAR'].map((b) => <td key={b}>{b}</td>)}</tr></thead>
      <tbody><tr><td>{s.kisi ?? '—'}</td><td>{s.odeme ? ODEME[s.odeme]?.[0] ?? s.odeme : '—'}</td><td>{s.banka ?? '—'}</td><td>{s.aciklama ?? '—'}</td><td>{para(s.alacak)}</td></tr></tbody>
    </table>
  )
  return <div className="e-mesaj">{s.aciklama}</div>
}

// Ekranın alt yarısında açılan müşteri ekstresi; üst kenarından sürüklenerek büyütülür
export default function Ekstre({ musteri, telefon, kapat }: { musteri: { id: number; ad: string | null; soyad: string | null }; telefon?: string | null; kapat: () => void }) {
  const [v, setV] = useState<{ id: number; toplam: number; satirlar: ESatir[] } | null>(null)
  const [adet, setAdet] = useState(300)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [secili, setSecili] = useState<number | null>(null)
  const [acik, setAcik] = useState<number | null>(null)
  const [ara, setAra] = useState('')
  const [yer, setYer] = useState(0)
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
  useEffect(() => { setV(null); setAdet(300); setSecili(null); setAcik(null); setAra(''); void yukle(300) }, [yukle])
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.pencere-arka')) kapat() }
    addEventListener('keydown', t); return () => removeEventListener('keydown', t)
  }, [kapat])
  const satirlar = useMemo(() => (v?.id === musteri.id ? v.satirlar : []), [v, musteri.id])
  const { kalan, odeyen, baglar, serit } = useMemo(() => {
    const d = cariDagit(satirlar), s = seritle(d.bag), odeyen = new Map<number, number[]>()
    for (const [t, m] of d.bag) for (const i of m.keys()) odeyen.set(i, [...(odeyen.get(i) ?? []), t])
    const gorunen = s.l.filter((g) => g.serit < EN_COK_SERIT), baglar: Baglanti[][] = satirlar.map(() => [])
    for (const g of gorunen) for (let i = g.ust; i <= g.alt; i++) baglar[i].push(g)
    return { kalan: d.kalan, odeyen, baglar, serit: Math.min(s.serit, EN_COK_SERIT) }
  }, [satirlar])
  // Son 300 hareketten hesaplanır; "daha eski hareketleri göster" puanı değiştirmez
  const puan = useMemo(() => odemePuani(satirlar.slice(0, 300), bugunIst()), [satirlar])
  const [puanAcik, setPuanAcik] = useState(false)
  useEffect(() => setPuanAcik(false), [musteri.id])
  const kelime = useMemo(() => sade(ara).split(' ').filter(Boolean), [ara])
  const bulunan = useMemo(() => (kelime.length ? satirlar.flatMap((s, i) => {
    const metin = [(s.satirlar ?? []).map((u) => u.ad), s.not, s.aciklama].flat().map((x) => sade(x ?? ''))
    return metin.some((m) => kelime.every((k) => m.includes(k))) ? [i] : []
  }) : []), [kelime, satirlar])
  useEffect(() => { setYer(0) }, [kelime])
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
          {puan ? <button aria-expanded={puanAcik} title="Puanın nasıl hesaplandığını göster" onClick={() => setPuanAcik((a) => !a)}><span>ÖDEME PUANI</span><b style={{ background: puan.renk }}>{puan.puan}</b><strong>{puan.harf} · {puan.ad}</strong>{puan.ozet && <small>{puan.ozet}</small>}</button>
            : <span className="e-puan-yok">ÖDEME PUANI: yeterli hareket yok</span>}
          {puan && puanAcik && <div className="e-puan-kutu" role="dialog" aria-label="Ödeme puanı ayrıntısı">
            {puan.satirlar.map((x) => <div key={x.ad}><b>{x.ad}</b><span>{x.yazi}</span><i>{x.puan}{x.en ? ` / ${x.en}` : ''}</i></div>)}
            <div className="e-puan-top"><b>Ödeme puanı</b><span>{puan.harf} · {puan.ad}</span><i>{puan.puan} / 100</i></div>
          </div>}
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
      <div className={`e-bakiye ${bakiye > 0.005 ? 'borc' : ''}`}><span>BAKİYE :</span><strong className={bakiye < -0.005 ? 'alacak' : ''}>{v ? `${para(Math.abs(bakiye))} TL (${bakiye > 0.005 ? 'BORÇ' : bakiye < -0.005 ? 'ALACAK' : 'SIFIR'})` : '—'}</strong></div>
      <div className="e-govde" ref={govde}>
        {hata && <div className="e-mesaj hata">{hata}</div>}
        {!v && !hata && <div className="e-mesaj">Ekstre yükleniyor…</div>}
        {bos && <div className="e-mesaj">Bu müşteriye ait ekstre hareketi yok.</div>}
        {satirlar.length > 0 && (
          <table className="e-tablo">
            <thead><tr>{['TARİH', 'İŞLEM', 'ÜRÜN NOTU', 'TESLİM EDEN', 'AÇIKLAMA', 'BORÇ', 'ALACAK', 'BAKİYE'].map((b) => <td key={b}>{b}</td>)}</tr></thead>
            <tbody>{satirlar.flatMap((s, i) => {
              const acikKalan = kalan.get(i), satis = acikKalan != null, kapandi = satis && acikKalan === 0, odeyenler = (odeyen.get(i) ?? []).map((t) => satirlar[t])
              const ayniGun = kapandi && odeyenler.length > 0 && odeyenler.every((t) => gunu(t) === gunu(s)), bulundu = bulunan.includes(i)
              const yontemler = [...new Set(odeyenler.map((t) => (t.odeme ? ODEME[t.odeme]?.[0] : undefined)).filter(Boolean))]
              const odeme = s.islem === 'Tahsilat' && s.odeme ? ODEME[s.odeme] ?? [s.odeme.toLocaleUpperCase('tr-TR'), 'other'] : null
              const sinif = [kapandi ? 'e-odendi' : satis ? 'e-cari' : s.islem === 'Tahsilat' ? 'e-tahsilat' : '', i === 0 ? 'e-son' : '', bulundu ? 'e-bulundu' : '', secili === s.no ? 'e-secili' : ''].join(' ')
              return [
                <tr key={s.no} data-i={i} className={sinif} tabIndex={0} aria-expanded={acik === s.no} title="Belge içeriğini aç / kapat"
                  onClick={() => { setSecili(s.no); setAcik((a) => (a === s.no ? null : s.no)) }} onKeyDown={(e) => { if (e.key === 'Enter') { setSecili(s.no); setAcik((a) => (a === s.no ? null : s.no)) } }}>
                  <td>{gun(s)}</td><td>{s.islem}</td><td>{s.islem === 'Tahsilat' ? s.kisi ?? '—' : s.not ?? '—'}</td><td className="e-kisi">{s.islem === 'Sipariş' ? s.kisi ?? '—' : '—'}</td>
                  <td className="e-aciklama" style={serit ? { paddingLeft: 10 + serit * SERIT } : undefined}>
                    <Cizgiler i={i} l={baglar[i]} serit={serit} satirlar={satirlar} />
                    {ayniGun ? <span className={`e-etiket e-${tur(odeyenler[0])}`}>{yontemler.length ? `${yontemler.join(' + ')} ÖDENDİ` : 'ÖDENDİ'}</span>
                      : kapandi ? <span className="e-etiket e-cari-odendi">CARİ ÖDENDİ</span>
                        : satis ? <span className="e-etiket e-cari-acik">{acikKalan < Math.round(s.borc * 100) ? `CARİ · kalan ${para(acikKalan / 100)}` : 'CARİ'}</span>
                          : odeme ? <span className={`e-etiket e-${odeme[1]}`}>{odeme[0]}{s.banka && odeme[1] !== 'cash' ? ` · ${s.banka.toLocaleUpperCase('tr-TR')}` : ''}</span> : null}
                    {s.aciklama ?? (satis || odeme ? '' : '—')}
                  </td>
                  <td className="e-para">{Number(s.borc) ? para(s.borc) : '—'}</td><td className="e-para">{Number(s.alacak) ? para(s.alacak) : '—'}</td>
                  <td className="e-para">{para(Math.abs(s.bakiye))} ({Number(s.bakiye) < -0.005 ? 'A' : 'B'})</td>
                </tr>,
                ...(acik === s.no ? [<tr key={`a${s.no}`} className="e-ayrinti"><td colSpan={8}><Ayrinti s={s} ara={kelime} /></td></tr>] : []),
              ]
            })}</tbody>
          </table>
        )}
        {v && satirlar.length < v.toplam && <button className="e-daha" disabled={bekle} onClick={() => { const n = adet * 4; setAdet(n); void yukle(n) }}>Daha eski hareketleri göster ({(v.toplam - satirlar.length).toLocaleString('tr-TR')} tane daha)</button>}
      </div>
    </section>
  )
}
