import { istekBitti, istekNo } from '../lib/istek'
import { iadeMi } from '../lib/depozit'
import { useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl, telefonGoster, buyuk } from '../lib/format'

// "jan da vit 1 propan 7000 tl dükkana at" gibi bir cümleden sipariş taslağı çıkarır; kullanıcı onaylayınca kaydeder
type Urun = { id: number; ad: string; normal_fiyat: number }
type Pl = { id: number; ad: string }
type Aday = { id: number; ad: string | null; soyad: string | null; unvan: string | null; grup: string | null; cari_verilir: boolean; telefon: string | null; adres: string | null; semt: string | null; benzerlik: number }
type Kalem = { urun_id: number; adet: number; fiyat: string }

const sade = (t: string) => t.toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' } as Record<string, string>)[h] ?? h)
const H = '[a-z0-9]'
// Sıra önemli: özel adlar önce
const TAKMA: [RegExp, number][] = [
  [/propan/, 6], [/promax/, 9], [/izomax/, 8], [/marin/, 7], [/sanayi|45 ?kg|45 ?lik|45'?lik/, 4], [/ticari|24 ?kg|24 ?luk|24'?luk|24 ?lu/, 3],
  [/piknik|2 ?kg|ikilik/, 5], [/uzun/, 2], [/sisman|12 ?kg|12 ?lik|12'?lik|tupu?/, 1], [/damacana|19 ?lt|su|sular|suyu/, 10],
  [/pet/, 11], [/bardak/, 15], [/soda/, 16], [/dedantor|regulator/, 48], [/hortum/, 52],
]
const FIIL = /\b(at|gonder|yolla|ver|gotur|kaydet|siparis|lutfen)\b/g

export function komutCoz(metin: string, plasiyerler: Pl[]) {
  let t = ' ' + sade(metin).replace(/[,;]/g, ' ') + ' '
  let fiyat: number | null = null
  const fm = t.match(/(\d[\d.]*(?:,\d+)?)\s*(tl|lira|₺)/)
  if (fm) { fiyat = Number(fm[1].replace(/\./g, '').replace(',', '.')); t = t.replace(fm[0], ' ') }
  // Plasiyer: yönelme ekiyle yazılır ("dükkana", "alpere", "mehmet aliye"); önce tam ad, sonra ilk ad denenir
  let plasiyer: number | null = null
  const EK = '(?:y?[ae]|n[ae])'
  const anahtarlar = plasiyerler.flatMap((p) => {
    const tam = sade(p.ad).trim().replace(/\s+/g, ' ')
    if (tam.includes('dukkan')) return [{ id: p.id, k: 'dukkan', uz: 99 }]
    return [{ id: p.id, k: tam.replace(/ /g, '\\s*'), uz: tam.length + 50 }, { id: p.id, k: tam.split(' ')[0], uz: tam.split(' ')[0].length }]
  }).sort((a, b) => b.uz - a.uz)
  for (const a of anahtarlar) {
    const r = new RegExp(`(?<!${H})${a.k}${EK}(?!${H})`)
    if (a.k.length >= 3 && r.test(t)) { plasiyer = a.id; t = t.replace(r, ' '); break }
  }
  const kalemler: { urun_id: number; adet: number }[] = []
  for (const [rx, id] of TAKMA) {
    const r = new RegExp(`(\\d+)?\\s*(?:adet\\s*)?(?<!${H})(?:${rx.source})(?!${H})`, 'g')
    t = t.replace(r, (_, n) => { kalemler.push({ urun_id: id, adet: Number(n ?? 1) || 1 }); return ' ' })
  }
  t = t.replace(FIIL, ' ').replace(/\b(\d{1,6}|adet|kg|lt|ve|ile|icin|a|e|ya|ye|na|ne)\b/g, ' ').replace(/\s+/g, ' ').trim()
  return { musteri: t, kalemler, fiyat, plasiyer }
}

export default function KomutSiparis({ kapat }: { kapat: () => void }) {
  const [metin, setMetin] = useState('')
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [plasiyerler, setPlasiyerler] = useState<Pl[]>([])
  const [adaylar, setAdaylar] = useState<Aday[] | null>(null)
  const [musteri, setMusteri] = useState<number | null>(null)
  const [kalemler, setKalemler] = useState<Kalem[]>([])
  const [plasiyer, setPlasiyer] = useState<number | ''>('')
  const [odeme, setOdeme] = useState('tahsil_edilecek')
  const [notlar, setNotlar] = useState('')
  const [durum, setDurum] = useState<{ t: string; m: string } | null>(null)
  const [bekle, setBekle] = useState(false)
  const [cozuldu, setCozuldu] = useState(false)
  useEffect(() => {
    sb.from('urun').select('id, ad, normal_fiyat').eq('aktif', true).order('sira').then(({ data }) => setUrunler(((data ?? []) as Urun[]).filter((u) => !iadeMi(u.ad))))
    sb.from('plasiyer').select('id, ad').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPlasiyerler(data ?? []))
  }, [])
  const coz = async () => {
    setDurum(null)
    const c = komutCoz(metin, plasiyerler)
    setKalemler(c.kalemler.map((k, i) => ({ ...k, fiyat: c.fiyat != null && i === 0 ? String(c.fiyat) : '' })))
    setPlasiyer(c.plasiyer ?? '')
    setCozuldu(true)
    setAdaylar(null); setMusteri(null)
    if (c.musteri.length < 3) { setAdaylar([]); return }
    const { data, error } = await sb.rpc('musteri_serbest_ara', { q: c.musteri })
    if (error) { hataKaydet(error); setDurum({ t: 'kirmizi', m: hataMetni(error) }); return }
    const l = (data ?? []) as Aday[]
    setAdaylar(l); setMusteri(l[0]?.id ?? null)
  }
  const secili = adaylar?.find((a) => a.id === musteri)
  const urunAd = (id: number) => urunler.find((u) => u.id === id)
  const toplam = useMemo(() => kalemler.reduce((t, k) => t + k.adet * (Number(k.fiyat.replace(',', '.')) || Number(urunAd(k.urun_id)?.normal_fiyat ?? 0)), 0), [kalemler, urunler]) // eslint-disable-line react-hooks/exhaustive-deps
  const gonder = async () => {
    if (!musteri) { setDurum({ t: 'kirmizi', m: 'Müşteri seçin.' }); return }
    if (!kalemler.length) { setDurum({ t: 'kirmizi', m: 'Ürün bulunamadı. Örn. "1 propan", "2 su", "12 kg".' }); return }
    if (odeme === 'cari' && secili && !secili.cari_verilir) { setDurum({ t: 'kirmizi', m: 'Bu müşteriye veresiye verilmiyor.' }); return }
    setBekle(true)
    const { data: ad } = await sb.from('adres').select('id').eq('musteri_id', musteri).order('varsayilan', { ascending: false }).order('mava_sira').limit(1)
    const govde = {
      musteri_id: musteri, adres_id: ad?.[0]?.id ?? null, plasiyer_id: plasiyer || null, odeme_durumu: odeme, belge_tipi: 'belgesiz', notlar,
      satirlar: kalemler.map((k) => (k.fiyat.trim() ? { urun_id: k.urun_id, adet: k.adet, elle_fiyat: Number(k.fiyat.replace(/\./g, '').replace(',', '.')) } : { urun_id: k.urun_id, adet: k.adet })),
    }
    const { data, error } = await sb.rpc('siparis_kaydet', { p: { ...govde, istek: istekNo('komut', govde) } })
    setBekle(false)
    if (error) { hataKaydet(error); setDurum({ t: 'kirmizi', m: hataMetni(error) }); return }
    istekBitti('komut')
    const fis = (data as { fis_no: number }[])?.[0]?.fis_no
    setDurum({ t: 'yesil', m: `Sipariş gönderildi · fiş ${fis} · ${plasiyerler.find((p) => p.id === plasiyer)?.ad ?? 'plasiyer atanmadı'}` })
    setMetin(''); setCozuldu(false); setAdaylar(null); setKalemler([]); setNotlar('')
  }
  const ad = (a: Aday) => [a.ad, a.soyad].filter(Boolean).join(' ') || a.unvan || ''
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Komutla sipariş">
        <h2 style={{ fontSize: 18 }}>⚡ Komutla Sipariş</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="giris-kutu" autoFocus value={metin} onChange={(e) => { setMetin(e.target.value); setCozuldu(false) }} onKeyDown={(e) => e.key === 'Enter' && coz()}
            placeholder="Örn. jan da vit 1 propan 7000 tl dükkana at" />
          <button className="dugme ana" disabled={metin.trim().length < 3} onClick={coz}>Anla</button>
        </div>
        <small className="soluk">Müşteri adı (ya da telefonu), adet ve ürün (propan, 12 kg, uzun, 24'lük, su, dedantör…), istersen fiyat ("7000 tl") ve plasiyer ("dükkana", "alpere") yaz. Enter'a bas; ne anladığımı gösteririm, onaylarsan gönderirim.</small>
        {cozuldu && <>
          <div className="kart" style={{ padding: 12, gap: 8 }}>
            <b>Müşteri</b>
            {!adaylar ? <span>Aranıyor…</span> : !adaylar.length ? <span className="uyari kirmizi">Müşteri bulunamadı. Adı ya da telefonu farklı yazmayı deneyin.</span> : adaylar.slice(0, 5).map((a) => (
              <label key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="radio" checked={musteri === a.id} onChange={() => setMusteri(a.id)} />
                <span><b>{ad(a)}</b>{a.grup && a.grup !== 'NORMAL' ? <small className="soluk"> · {a.grup}</small> : null}<br /><small className="soluk">{[a.semt, a.adres, telefonGoster(a.telefon)].filter(Boolean).join(' · ')}</small></span>
              </label>
            ))}
          </div>
          <table className="liste">
            <thead><tr><th>Ürün</th><th style={{ width: 80 }}>Adet</th><th style={{ width: 130 }}>Birim fiyat</th><th /></tr></thead>
            <tbody>
              {kalemler.map((k, i) => (
                <tr key={i}>
                  <td><select className="giris-kutu" style={{ padding: '4px 6px' }} value={k.urun_id} onChange={(e) => setKalemler((l) => l.map((x, j) => (j === i ? { ...x, urun_id: Number(e.target.value) } : x)))}>
                    {urunler.map((u) => <option key={u.id} value={u.id}>{u.ad}</option>)}</select></td>
                  <td><input className="giris-kutu" style={{ padding: '4px 6px', textAlign: 'right' }} inputMode="numeric" value={k.adet} onChange={(e) => setKalemler((l) => l.map((x, j) => (j === i ? { ...x, adet: Number(e.target.value.replace(/\D/g, '')) || 0 } : x)))} /></td>
                  <td><input className="giris-kutu" style={{ padding: '4px 6px', textAlign: 'right' }} inputMode="decimal" value={k.fiyat} placeholder={`liste: ${tl(urunAd(k.urun_id)?.normal_fiyat ?? 0)}`} onChange={(e) => setKalemler((l) => l.map((x, j) => (j === i ? { ...x, fiyat: e.target.value } : x)))} /></td>
                  <td><button className="dugme" style={{ padding: '2px 8px' }} onClick={() => setKalemler((l) => l.filter((_, j) => j !== i))}>×</button></td>
                </tr>
              ))}
              {!kalemler.length && <tr><td colSpan={4} className="uyari kirmizi">Ürün anlaşılamadı. Aşağıdan ekleyin.</td></tr>}
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="dugme" onClick={() => setKalemler((l) => [...l, { urun_id: urunler[0]?.id ?? 1, adet: 1, fiyat: '' }])}>+ Ürün</button>
            <b style={{ marginLeft: 'auto' }}>Toplam: {tl(toplam)}</b>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label className="alan">PLASİYER<select className="giris-kutu" value={plasiyer} onChange={(e) => setPlasiyer(Number(e.target.value) || '')}><option value="">Atanmadı</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}</select></label>
            <label className="alan">ÖDEME<select className="giris-kutu" value={odeme} onChange={(e) => setOdeme(e.target.value)}><option value="tahsil_edilecek">Teslimde Alınacak</option><option value="cari">Veresiye (Cari)</option></select></label>
          </div>
          <label className="alan">NOT<input className="giris-kutu" value={notlar} onChange={(e) => setNotlar(e.target.value)} /></label>
        </>}
        {durum && <div className={`uyari ${durum.t}`}>{durum.m}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Kapat</button>
          {cozuldu && <button className="dugme ana" disabled={bekle || !musteri || !kalemler.length} onClick={gonder}>{bekle ? 'Gönderiliyor…' : 'Siparişi Gönder'}</button>}
        </div>
      </div>
    </div>
  )
}
