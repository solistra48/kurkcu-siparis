import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { boy, tupSira } from '../lib/tup'
import { hesapla } from '../lib/hesapla'
import './depoRapor.css'

// Ana depo tek depo gibi girilir: bütün ana deponun dolusu ve boşu. Araçlar burada sorulmaz; onlar bilgisayarda Depolar sayfasında tiklenir.
// Kutular programdaki adetle dolu açılır; yazılan toplamdan araçlardaki düşülüp kalanı ANA DEPO'ya yazılır (sunucuda).
type Durum = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number; sayilan_dolu: number | null; sayilan_bos: number | null }
const BOYLAR = ['2', '12', '24', '45', 'DAM']
const boyAd = (b: string) => (b === 'DAM' ? 'Damacana' : `${b} KG`)

export default function AnaDepoGiris({ gun, depolar, eskiGun, gonderildi }: { gun: string; depolar: { id: number; tur: string }[]; eskiGun: boolean; gonderildi: () => void }) {
  const [v, setV] = useState<{ urunler: { id: number; ad: string; dolu: number }[]; bos: Record<string, number>; bosYazildi: Set<string>; zaman: string | null } | null>(null)
  const [dolu, setDolu] = useState<Record<number, string>>({})
  const [bos, setBos] = useState<Record<string, string>>({})
  const [notu, setNotu] = useState('')
  const [bekle, setBekle] = useState(false)
  const [hata, setHata] = useState('')
  const ids = depolar.map((d) => d.id).join(','), ana = depolar.find((d) => d.tur === 'ana')?.id
  const yukle = useCallback(async () => {
    const [s, u, b, g] = await Promise.all([
      sb.rpc('depo_durum', { p_gun: gun }), sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
      sb.from('ana_bos_sayim').select('boy').eq('gun', gun), sb.from('depo_sayim_gonderim').select('zaman, islem_notu').eq('gun', gun).eq('depo_id', ana ?? 0).maybeSingle(),
    ])
    const e = s.error ?? u.error ?? b.error ?? g.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const id = new Set(ids.split(',').map(Number)), l = ((s.data ?? []) as Durum[]).filter((x) => id.has(x.depo_id))
    const adet = (x: Durum, k: 'dolu' | 'bos') => x[`sayilan_${k}`] ?? (x.devir_gun ? x[`beklenen_${k}`] : Math.max(0, x[`beklenen_${k}`]))
    const urun = (u.data ?? []) as { id: number; ad: string }[], ad = new Map(urun.map((x) => [x.id, x.ad]))
    const urunler = urun.map((x) => ({ ...x, dolu: l.filter((y) => y.urun_id === x.id).reduce((t, y) => t + adet(y, 'dolu'), 0) })).sort((a, c) => tupSira(a.ad) - tupSira(c.ad))
    const boslar = Object.fromEntries(BOYLAR.map((c) => [c, l.filter((y) => ad.has(y.urun_id) && boy(ad.get(y.urun_id)!) === c).reduce((t, y) => t + adet(y, 'bos'), 0)]))
    const yazildi = new Set((b.data ?? []).map((x) => x.boy as string))
    setV({ urunler, bos: boslar, bosYazildi: yazildi, zaman: g.data?.zaman ?? null })
    setDolu(Object.fromEntries(urunler.map((x) => [x.id, String(Math.max(0, x.dolu))]))); setNotu(g.data?.islem_notu ?? '')
    setBos(Object.fromEntries(BOYLAR.map((c) => [c, yazildi.has(c) ? String(boslar[c]) : ''])))
  }, [gun, ids, ana])
  useEffect(() => { void yukle() }, [yukle])

  if (!v) return <p className="soluk">{hata || 'Yükleniyor…'}</p>
  if (!eskiGun && gun < bugunIst(1)) return <p className="soluk">Eski günün sayımını merkez düzeltir.</p>
  const sayi = (x: string) => { const n = hesapla(x); return n != null && n >= 0 ? n : null }
  const gonder = async () => {
    const d = v.urunler.map((u) => ({ urun_id: u.id, dolu: sayi(dolu[u.id] ?? ''), ad: u.ad })), yok = d.find((x) => x.dolu == null)
    if (yok) { setHata(`${yok.ad}: adet girin; ürün yoksa 0 yazın.`); return }
    const b = BOYLAR.map((c) => ({ boy: c, yazi: (bos[c] ?? '').trim() })).filter((x) => x.yazi).map((x) => ({ boy: x.boy, adet: sayi(x.yazi) }))
    const yanlis = b.find((x) => x.adet == null)
    if (yanlis) { setHata(`${boyAd(yanlis.boy)} boş: adedi kontrol edin.`); return }
    const eksik = BOYLAR.filter((c) => !(bos[c] ?? '').trim())
    if (!confirm(`Ana depo sayımı gönderilsin mi?${eksik.length ? `\n\nBoşu yazılmayan: ${eksik.map(boyAd).join(', ')}. Bunların boşu programdaki gibi kalır.` : ''}`)) return
    setBekle(true); setHata('')
    const { error } = await sb.rpc('ana_depo_sayim_gonder', { p: { gun, satirlar: d.map((x) => ({ urun_id: x.urun_id, dolu: x.dolu })), boslar: b, islem_notu: notu.trim() } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else gonderildi()
  }
  const kutu = (ad: string, deger: string, yaz: (x: string) => void, ipucu?: string) => <input type="text" inputMode="numeric" autoComplete="off" aria-label={ad} placeholder={ipucu} value={deger} className={deger ? 'kayitli' : undefined}
    onFocus={(e) => e.target.select()} onChange={(e) => { setHata(''); yaz(e.target.value) }} onBlur={(e) => { if (/[+-]/.test(e.target.value)) { const n = hesapla(e.target.value.replace(/[\s+-]+$/, '')); if (n != null) yaz(String(n)) } }} />
  return (
    <form className="ds" noValidate onSubmit={(e) => { e.preventDefault(); if (!bekle) void gonder() }}>
      <div className="ds-kart"><h2>ANA DEPO</h2><p>{tarih(gun)} · {v.zaman ? `Son gönderim ${saat(v.zaman)}` : 'Bu gün için gönderilmedi.'}</p></div>
      <div className="ds-kart"><h2>Dolu</h2><p>Bütün ana deponun toplamı, araçlar dahil. Programdaki adetler yazılı gelir, yanlış olanı değiştirin.</p>
        <table className="ds-ikili"><tbody>{v.urunler.map((u) => <tr key={u.id}><td>{u.ad}</td><td>{kutu(`${u.ad} dolu`, dolu[u.id] ?? '', (x) => setDolu((o) => ({ ...o, [u.id]: x })))}{sayi(dolu[u.id] ?? '') !== u.dolu && <small>programda {u.dolu}</small>}</td></tr>)}</tbody></table></div>
      <div className="ds-kart"><h2>Boş</h2><p>Saydığınız boşları yazın.</p>
        <table className="ds-ikili"><tbody>{BOYLAR.map((c) => <tr key={c}><td>{boyAd(c)}</td><td>{kutu(`${boyAd(c)} boş`, bos[c] ?? '', (x) => setBos((o) => ({ ...o, [c]: x })), 'Adet')}<small>programda {v.bos[c]}</small></td></tr>)}</tbody></table></div>
      <div className="ds-kart"><label>Not (isteğe bağlı)<textarea rows={2} maxLength={2000} value={notu} onChange={(e) => setNotu(e.target.value)} /></label></div>
      {hata && <div className="ds-durum hata dy-mesaj" role="alert">{hata}</div>}
      <div className="ds-gonder"><button disabled={bekle}>{bekle ? 'Gönderiliyor…' : v.zaman ? 'Düzeltilmiş sayımı gönder' : 'Ana depo sayımını gönder'}</button></div>
    </form>
  )
}
