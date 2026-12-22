import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih } from '../lib/format'
import { hesapla } from '../lib/hesapla'
import { bugunIst } from '../lib/depoKuyruk'
import { MERKEZ_DEPO } from '../lib/merkez'
import { eksiFisleri, eksiOner, type EksiDepo, type EksiSatir, type Stoklar } from '../lib/eksiStok'

type Veri = { satirlar: EksiSatir[]; stok: Stoklar; depolar: EksiDepo[] }
const n = (x: number) => x.toLocaleString('tr-TR')

// Seçilen günün sonunda eksiye düşen dolu stoklar ve bu ürünlerin diğer depolardaki mevcudu
async function eksiOku(gun: string): Promise<Veri> {
  const [d, a, b] = await Promise.all([
    sb.from('depo').select('id, ad, tur, ana_depo, sayim_disi').eq('aktif', true).order('id'),
    sb.rpc('depo_durum', { p_gun: gun }).lt('beklenen_dolu', 0),
    sb.rpc('diger_stok', { p_gun: gun }).lt('adet', 0),
  ])
  const e = d.error ?? a.error ?? b.error
  if (e) throw e
  const depolar = d.data as EksiDepo[]
  const eksi = [...((a.data ?? []) as { depo_id: number; urun_id: number; beklenen_dolu: number }[]).map((x) => ({ depo: x.depo_id, urun: x.urun_id, kalan: Number(x.beklenen_dolu) })),
    ...((b.data ?? []) as { depo_id: number; urun_id: number; adet: number }[]).map((x) => ({ depo: x.depo_id, urun: x.urun_id, kalan: Number(x.adet) }))].filter((x) => depolar.some((y) => y.id === x.depo && !y.sayim_disi))
  if (!eksi.length) return { satirlar: [], stok: {}, depolar }
  const ids = [...new Set(eksi.map((x) => x.urun))]
  const [u, s, t] = await Promise.all([
    sb.from('urun').select('id, ad, sira, grup:urun_grubu(sira)').in('id', ids),
    sb.rpc('depo_durum', { p_gun: gun }).in('urun_id', ids), sb.rpc('diger_stok', { p_gun: gun }).in('urun_id', ids),
  ])
  const e2 = u.error ?? s.error ?? t.error
  if (e2) throw e2
  const stok: Stoklar = {}
  for (const x of (s.data ?? []) as { depo_id: number; urun_id: number; beklenen_dolu: number; beklenen_arizali: number }[]) stok[`${x.depo_id}-${x.urun_id}`] = x.beklenen_dolu - x.beklenen_arizali
  for (const x of (t.data ?? []) as { depo_id: number; urun_id: number; adet: number }[]) stok[`${x.depo_id}-${x.urun_id}`] = Number(x.adet)
  const urun = (u.data ?? []) as unknown as { id: number; ad: string; sira: number; grup: { sira: number } | null }[]
  const yer = (id: number) => { const x = urun.find((y) => y.id === id); return (x?.grup?.sira ?? 99) * 10000 + (x?.sira ?? 0) }
  // Merkez en üstte, sonra depo sırası
  eksi.sort((x, y) => Number(y.depo === MERKEZ_DEPO) - Number(x.depo === MERKEZ_DEPO) || x.depo - y.depo || yer(x.urun) - yer(y.urun))
  return { satirlar: eksiOner(eksi.map((x) => ({ ...x, ad: urun.find((y) => y.id === x.urun)?.ad ?? String(x.urun) })), stok, depolar), stok, depolar }
}

// Günlük Kasa'daki düğme: ekside kaç ürün olduğunu gösterir, basınca fiş taslağı açılır. Onaylanmadan hiçbir şey yazılmaz.
export default function EksiStok({ gun, tetik, bitti }: { gun: string; tetik: unknown; bitti: () => void }) {
  const [adet, setAdet] = useState<number | null>(null)
  const [acik, setAcik] = useState(false)
  useEffect(() => {
    let iptal = false
    setAdet(null)
    if (!gun) return
    void Promise.all([sb.rpc('depo_durum', { p_gun: gun }).lt('beklenen_dolu', 0), sb.rpc('diger_stok', { p_gun: gun }).lt('adet', 0)]).then(([a, b]) => { if (!iptal && !a.error && !b.error) setAdet((a.data ?? []).length + (b.data ?? []).length) })
    return () => { iptal = true }
  }, [gun, tetik])
  return <>
    <button className={`k-btn ${adet ? 'kirmizi' : 'beyaz'}`} style={{ height: 33 }} disabled={!gun} onClick={() => setAcik(true)}>Eksiye düşen stokları düzelt{adet ? ` (${adet})` : ''}</button>
    {acik && <Pencere gun={gun} kapat={() => setAcik(false)} bitti={bitti} />}
  </>
}

function Pencere({ gun, kapat, bitti }: { gun: string; kapat: () => void; bitti: () => void }) {
  const [v, setV] = useState<Veri | null>(null)
  const [hata, setHata] = useState('')
  const [mesaj, setMesaj] = useState('')
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => { try { setV(await eksiOku(gun)) } catch (e) { hataKaydet(e); setHata(hataMetni(e)) } }, [gun])
  useEffect(() => { void yukle() }, [yukle])
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !bekle) kapat() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [bekle, kapat])

  const gunUygun = gun <= bugunIst() && gun >= bugunIst(6)
  const depoAd = (id: number | '') => v?.depolar.find((d) => d.id === id)?.ad ?? ''
  const disi = (id: number | '') => !!v?.depolar.find((d) => d.id === id)?.sayim_disi
  const varOlan = (depo: number | '', urun: number) => v?.stok[`${depo}-${urun}`] ?? 0
  const degis = (i: number, a: Partial<EksiSatir>) => { setHata(''); setMesaj(''); setV((x) => x && { ...x, satirlar: x.satirlar.map((s, j) => (j === i ? { ...s, ...a } : s)) }) }
  const satirlar = v?.satirlar ?? [], secili = satirlar.filter((s) => s.secili)
  // Aynı depodan aynı ürün birkaç yere gidiyorsa toplamına bakılır
  const sonra = (s: EksiSatir) => varOlan(s.kaynak, s.urun) - secili.filter((x) => x.kaynak === s.kaynak && x.urun === s.urun).reduce((t, x) => t + (hesapla(x.miktar) ?? 0), 0) - (s.secili ? 0 : hesapla(s.miktar) ?? 0)
  const yetmez = (s: EksiSatir) => !!s.kaynak && !disi(s.kaynak) && sonra(s) < 0
  const fisler = eksiFisleri(secili)

  const kaydet = async () => {
    setHata(''); setMesaj('')
    const eksik = secili.find((s) => !s.kaynak || !(hesapla(s.miktar)! > 0))
    if (eksik) return setHata(`${depoAd(eksik.depo)} · ${eksik.ad}: ${eksik.kaynak ? 'miktarı kontrol edin.' : 'hangi depodan alınacağını seçin.'}`)
    const az = secili.filter(yetmez)
    if (az.length && !confirm(`Bu depolarda yeterli stok görünmüyor, fiş kaydedilirse onlar eksiye düşer:\n\n${az.map((s) => `${depoAd(s.kaynak)} · ${s.ad}: ${n(varOlan(s.kaynak, s.urun))} var`).join('\n')}\n\nYine de kaydedilsin mi?`)) return
    setBekle(true)
    let yazilan = 0
    try {
      // Pencere açıkken satış ya da başka fiş girilmişse eski rakamla fiş kesilmez
      const y = await eksiOku(gun)
      if (secili.some((s) => y.satirlar.find((x) => x.depo === s.depo && x.urun === s.urun)?.kalan !== s.kalan || (y.stok[`${s.kaynak}-${s.urun}`] ?? 0) !== varOlan(s.kaynak, s.urun))) {
        setV(y); setHata('Siz bakarken stoklar değişti, fiş kaydedilmedi. Liste yenilendi, kontrol edip tekrar onaylayın.'); return
      }
      for (const f of fisler) {
        const { error } = await sb.rpc('depo_hareket_ekle', { p: { tur: 'transfer', gun, depo_id: f.kaynak, karsi_depo_id: f.depo, aciklama: 'Eksi stok düzeltme', satirlar: f.satirlar } })
        if (error) throw error
        yazilan++
      }
      setMesaj(`${yazilan} depo fişi kaydedildi: ${fisler.map((f) => `${depoAd(f.kaynak)} → ${depoAd(f.depo)}`).join(', ')}`)
      await yukle()
    } catch (e) {
      hataKaydet(e); await yukle()
      setHata(`${hataMetni(e)}${yazilan ? ` ${yazilan} fiş kaydedildi, kalanlar kaydedilmedi.` : ''} Aşağıda hâlâ ekside olanlar duruyor.`)
    } finally { setBekle(false); if (yazilan) bitti() }
  }

  return (
    <div className="pencere-arka">
      <div className="pencere hesap-al eksi-stok" role="dialog" aria-modal="true" aria-label="Eksiye düşen stoklar">
        <h2 style={{ margin: 0 }}>Eksiye düşen stoklar · {tarih(gun)}</h2>
        {mesaj && <div className="k-mesaj tamam" style={{ margin: 0 }} role="status">✓ {mesaj}</div>}
        {hata && <div className="k-mesaj hata" style={{ margin: 0 }} role="alert">{hata}</div>}
        {!v ? !hata && <p>Yükleniyor…</p> : !satirlar.length ? <p style={{ fontSize: 16 }}>Ekside stok yok.</p> : <>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>Hepsini şu depodan al
            <select className="k-kutu" style={{ width: 230 }} value="" aria-label="Hepsini şu depodan al" onChange={(e) => { const k = Number(e.target.value); setHata(''); setMesaj(''); if (k) setV((x) => x && { ...x, satirlar: x.satirlar.map((s) => (s.depo === k ? s : { ...s, kaynak: k, secili: true })) }) }}>
              <option value="">Seçin</option>{v.depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}{d.sayim_disi ? ' (sayım dışı)' : ''}</option>)}
            </select></label>
          <div style={{ overflowX: 'auto' }}><table className="k-tablo eksi-tablo">
            <thead><tr><th /><th>DEPO</th><th className="sol">ÜRÜN</th><th>KALAN</th><th>HANGİ DEPODAN</th><th>MİKTAR</th><th>O DEPODA KALACAK</th></tr></thead>
            <tbody>{satirlar.map((s, i) => (
              <tr key={`${s.depo}-${s.urun}`} className={s.secili ? undefined : 'haric'}>
                <td><input type="checkbox" checked={s.secili} onChange={() => degis(i, { secili: !s.secili })} aria-label={`${depoAd(s.depo)} ${s.ad} fişe girsin`} /></td>
                <td>{depoAd(s.depo)}</td><td className="sol">{s.ad}</td><td style={{ color: '#B91C1C', fontWeight: 700 }}>{n(s.kalan)}</td>
                <td><select className="k-kutu" value={s.kaynak} onChange={(e) => degis(i, { kaynak: Number(e.target.value) || '', secili: !!Number(e.target.value) })} aria-label={`${s.ad} hangi depodan`}>
                  <option value="">Seçin</option>
                  {v.depolar.filter((d) => d.id !== s.depo).sort((a, b) => (b.sayim_disi ? -1e6 : varOlan(b.id, s.urun)) - (a.sayim_disi ? -1e6 : varOlan(a.id, s.urun))).map((d) => <option key={d.id} value={d.id}>{d.ad} ({d.sayim_disi ? 'sayım dışı' : n(varOlan(d.id, s.urun))})</option>)}
                </select></td>
                <td><input className="k-kutu" style={{ width: 80, textAlign: 'right' }} inputMode="numeric" value={s.miktar} onFocus={(e) => e.target.select()} onChange={(e) => degis(i, { miktar: e.target.value })} aria-label={`${s.ad} miktar`} /></td>
                <td>{!s.kaynak ? <small>Ana depoda yeterli yok, depo seçin</small> : disi(s.kaynak) ? '—' : <b style={{ color: yetmez(s) ? '#B91C1C' : undefined }}>{n(sonra(s))}{yetmez(s) && ' · yetmiyor'}</b>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!gunUygun ? <div className="k-mesaj hata" style={{ margin: 0 }}>Depo fişi yalnız bugün ve önceki 6 gün için kesilebilir.</div>
            : <p className="ho-bilgi">{fisler.length ? <>Onaylarsanız <b>{tarih(gun)}</b> tarihli {fisler.length} depo fişi kaydedilir: {fisler.map((f) => `${depoAd(f.kaynak) || '?'} → ${depoAd(f.depo)}`).join(', ')}. Yanlış olursa Depo Fişleri'nden iptal edebilirsiniz.</> : 'Fişe girecek ürünleri işaretleyin.'}</p>}
        </>}
        <div className="ho-alt">{satirlar.length > 0 && <button className="ho-kapat" disabled={bekle || !secili.length || !gunUygun} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : 'Onayla ve fişi kaydet'}</button>}<button className="dugme" disabled={bekle} onClick={kapat}>Kapat</button></div>
      </div>
    </div>
  )
}
