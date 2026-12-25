import { useCallback, useEffect, useState, type KeyboardEvent } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { hesapla } from '../lib/hesapla'
import { ANA_BOYLAR, anaDolu, boyAd, type AnaDurum } from '../lib/anaDepo'
import './depoRapor.css'

// Ana depo tek depo gibi girilir. Dolu burada yazılmaz: bilgisayarda (Depolar sayfası) teyit edilip tiklenenlerin toplamı kendiliğinden gelir. Yalnız boşlar yazılır.
export default function AnaDepoGiris({ gun, depolar, eskiGun, gonderildi }: { gun: string; depolar: { id: number }[]; eskiGun: boolean; gonderildi: () => void }) {
  const [v, setV] = useState<{ dolu: { id: number; ad: string; dolu: number }[]; tikli: number; bos: Record<string, number>; zaman: string | null } | null>(null)
  const [bos, setBos] = useState<Record<string, string>>({})
  const [bekle, setBekle] = useState(false)
  const [hata, setHata] = useState('')
  const ids = depolar.map((d) => d.id).join(',')
  const yukle = useCallback(async () => {
    const [s, u, b, g] = await Promise.all([
      sb.rpc('depo_durum', { p_gun: gun }), sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
      sb.from('ana_bos_sayim').select('boy, adet, zaman').eq('gun', gun), sb.from('depo_sayim_gonderim').select('depo_id').eq('gun', gun),
    ])
    const e = s.error ?? u.error ?? b.error ?? g.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const ana = new Set(ids.split(',').map(Number)), tikli = new Set((g.data ?? []).map((x) => x.depo_id as number).filter((x) => ana.has(x)))
    const l = (b.data ?? []) as { boy: string; adet: number; zaman: string }[], kayit = Object.fromEntries(l.map((x) => [x.boy, x.adet]))
    setHata('')
    setV({ dolu: anaDolu((s.data ?? []) as AnaDurum[], tikli, new Map((u.data ?? []).map((x) => [x.id as number, x.ad as string]))), tikli: tikli.size, bos: kayit, zaman: l.map((x) => x.zaman).sort().pop() ?? null })
    setBos(Object.fromEntries(Object.entries(kayit).map(([k, x]) => [k, String(x)])))
  }, [gun, ids])
  useEffect(() => { void yukle() }, [yukle])

  if (!v) return <p className="soluk">{hata || 'Yükleniyor…'}</p>
  const yazar = eskiGun || gun >= bugunIst(1)
  const sayi = (x: string) => { const n = hesapla(x); return n != null && n >= 0 ? n : null }
  const gonder = async () => {
    const dolu = ANA_BOYLAR.map((c) => ({ boy: c, yazi: (bos[c] ?? '').trim() })), yanlis = dolu.find((x) => x.yazi && sayi(x.yazi) == null)
    if (yanlis) { setHata(`${boyAd(yanlis.boy)} boş: adedi kontrol edin.`); return }
    if (!dolu.some((x) => x.yazi)) { setHata('En az bir boş adedi yazın.'); return }
    setBekle(true); setHata('')
    // Silinen kutunun önceki sayımı da silinir; hiç yazılmamış olan gönderilmez
    const { error } = await sb.rpc('ana_bos_kaydet', { p_gun: gun, p: dolu.filter((x) => x.yazi || v.bos[x.boy] != null).map((x) => ({ boy: x.boy, adet: x.yazi ? sayi(x.yazi) : null })) })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else gonderildi()
  }
  // "12+4+6" yazılıp kutudan çıkınca ya da Enter'a basınca kutuda 22 kalır; Enter sıradaki kutuya geçer (plasiyerin sayım ekranı gibi)
  const topla = (c: string, x: string) => { if (!/[+-]/.test(x)) return; const n = hesapla(x.replace(/[\s+-]+$/, '')); if (n != null) setBos((o) => ({ ...o, [c]: String(n) })) }
  const sonraki = (e: KeyboardEvent<HTMLInputElement>, c: string) => {
    if (e.key !== 'Enter') return
    topla(c, e.currentTarget.value)
    const l = [...(e.currentTarget.form?.querySelectorAll('input') ?? [])], n = l[l.indexOf(e.currentTarget) + 1]
    if (n) { e.preventDefault(); n.focus() }
  }
  return (
    <form className="ds" noValidate onSubmit={(e) => { e.preventDefault(); if (!bekle) void gonder() }}>
      <div className="ds-kart dy-ana"><div className="dy-bas"><h2>ANA DEPO · Dolu</h2><button type="button" className="sessiz" onClick={() => void yukle()}>↻ Yenile</button></div>
        <p>{tarih(gun)} · Web'de {v.tikli} / {depolar.length} teyit edildi. Toplamı kendiliğinden gelir.</p>
        {v.dolu.length > 0 ? <table className="dy-toplam"><tbody>{v.dolu.map((u) => <tr key={u.id}><td>{u.ad}</td><td>{u.dolu}</td></tr>)}</tbody></table> : <p><b className="yok">{v.tikli ? 'Teyit edilenlerde dolu yok.' : 'Dolular henüz teyit edilmedi.'}</b></p>}</div>
      <div className="ds-kart"><h2>Boş</h2><p>{!yazar ? 'Eski günün sayımını merkez düzeltir.' : v.zaman ? `Son gönderim ${saat(v.zaman)}` : 'Saydığınız boşları yazın.'}</p>
        <table className="ds-ikili"><tbody>{ANA_BOYLAR.map((c) => <tr key={c}><td>{boyAd(c)}</td><td><input type="text" inputMode="numeric" autoComplete="off" disabled={!yazar} aria-label={`${boyAd(c)} boş`} placeholder="Adet" value={bos[c] ?? ''} className={bos[c] ? 'kayitli' : undefined}
          onFocus={(e) => e.target.select()} onChange={(e) => { setHata(''); setBos((o) => ({ ...o, [c]: e.target.value })) }} onBlur={(e) => topla(c, e.target.value)} onKeyDown={(e) => sonraki(e, c)} /></td></tr>)}</tbody></table></div>
      {hata && <div className="ds-durum hata dy-mesaj" role="alert">{hata}</div>}
      {yazar && <div className="ds-gonder"><button disabled={bekle}>{bekle ? 'Gönderiliyor…' : v.zaman ? 'Düzeltilmiş boşları gönder' : 'Boşları gönder'}</button></div>}
    </form>
  )
}
