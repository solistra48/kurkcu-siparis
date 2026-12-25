import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { boy, tupSira } from '../lib/tup'
import { hesapla } from '../lib/hesapla'
import DepoRapor from './DepoRapor'
import './depoRapor.css'

// Ana depo ve araçlarının telefona uygun ekranı: her araç bir kart, dolusu kontrol edilip tiklenir; boşlar bütün ana depo için toplu yazılır
type Depo = { id: number; ad: string; tur: string }
type Satir = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number; sayilan_dolu: number | null; sayilan_bos: number | null }
type Gon = { depo_id: number; zaman: string; tikli: boolean }
const BOYLAR = ['2', '12', '24', '45', 'DAM']
const boyAd = (b: string) => (b === 'DAM' ? 'Damacana' : /^\d/.test(b) ? `${b} KG` : b)

export default function AnaDepoListe({ gun, depolar, girer, eskiGun }: { gun: string; depolar: Depo[]; girer: boolean; eskiGun: boolean }) {
  const [v, setV] = useState<{ s: Satir[]; g: Gon[]; ad: Map<number, string>; bos: Record<string, number> } | null>(null)
  const [duzelt, setDuzelt] = useState<Depo | null>(null)
  const [yazi, setYazi] = useState<Record<string, string>>({})
  const [bekle, setBekle] = useState(false)
  const [durum, setDurum] = useState<[string, boolean] | null>(null)
  const yukle = useCallback(async () => {
    const [s, g, u, b] = await Promise.all([
      sb.rpc('depo_durum', { p_gun: gun }), sb.from('depo_sayim_gonderim').select('depo_id, zaman, tikli').eq('gun', gun),
      sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true), sb.from('ana_bos_sayim').select('boy, adet').eq('gun', gun),
    ])
    const e = s.error ?? g.error ?? u.error ?? b.error
    if (e) { hataKaydet(e); setDurum([hataMetni(e), true]); return }
    setV({ s: (s.data ?? []) as Satir[], g: g.data as Gon[], ad: new Map((u.data ?? []).map((x) => [x.id as number, x.ad as string])), bos: Object.fromEntries((b.data ?? []).map((x) => [x.boy as string, x.adet as number])) })
  }, [gun])
  useEffect(() => { void yukle() }, [yukle])

  if (!v) return <p className="soluk">{durum?.[0] ?? 'Yükleniyor…'}</p>
  const yazar = girer && (eskiGun || gun >= bugunIst(1)) // depocu yalnız bugünü ve dünü değiştirir
  const satir = (id: number) => v.s.filter((x) => x.depo_id === id && v.ad.has(x.urun_id)).map((x) => ({ ...x, ad: v.ad.get(x.urun_id)!, dolu: x.sayilan_dolu ?? (x.devir_gun ? x.beklenen_dolu : Math.max(0, x.beklenen_dolu)) })).sort((a, b) => tupSira(a.ad) - tupSira(b.ad))
  const gon = (id: number) => v.g.find((x) => x.depo_id === id)
  const ids = depolar.map((d) => d.id), sirali = [...depolar].sort((a, b) => Number(a.tur === 'ana') - Number(b.tur === 'ana') || a.id - b.id)
  const bosTop = (b: string) => v.s.filter((x) => ids.includes(x.depo_id) && boy(v.ad.get(x.urun_id) ?? '') === b).reduce((t, x) => t + (x.sayilan_bos ?? (x.devir_gun ? x.beklenen_bos : Math.max(0, x.beklenen_bos))), 0)

  const islem = async (f: () => PromiseLike<{ error: unknown }>, basari: string) => {
    setBekle(true); setDurum(null)
    const { error } = await f()
    if (error) { hataKaydet(error); setDurum([hataMetni(error), true]) } else { await yukle(); setDurum([basari, false]) }
    setBekle(false); return !error
  }
  const tikle = (d: Depo, g?: Gon) => {
    if (g && !confirm(g.tikli ? `${d.ad} için kontrol işareti kaldırılsın mı?` : `${d.ad} için elle yazılan adetler silinsin mi? Mevcut yeniden fişlere göre hesaplanır.`)) return
    void islem(() => sb.rpc('depo_tik', { p_depo: d.id, p_gun: gun, p_tik: !g }), g ? `${d.ad}: işaret kaldırıldı.` : `${d.ad} kontrol edildi.`)
  }
  const yanlis = Object.values(yazi).some((x) => { const n = x.trim() ? hesapla(x) : 0; return n == null || n < 0 })
  const bosKaydet = async () => { if (await islem(() => sb.rpc('ana_bos_kaydet', { p_gun: gun, p: Object.entries(yazi).map(([b, x]) => ({ boy: b, adet: x.trim() ? hesapla(x) : null })) }), 'Boşlar kaydedildi.')) setYazi({}) }

  if (duzelt) return <>
    <button type="button" className="dy-geri" onClick={() => setDuzelt(null)}>← Ana Depo</button>
    <DepoRapor depo={duzelt} kisi="" plasiyer={null} gun={gun} ana mevcutla beklenen={satir(duzelt.id).filter((x) => x.devir_gun).map((x) => ({ urun_id: x.urun_id, beklenen_dolu: x.beklenen_dolu, beklenen_bos: x.beklenen_bos }))}
      gonderildi={() => { setDurum([`${duzelt.ad} düzeltildi.`, false]); setDuzelt(null); void yukle() }} />
  </>
  return (
    <div className="ds dy">
      <div className="dy-ozet"><b>ANA DEPO · {depolar.filter((d) => gon(d.id)).length} / {depolar.length} kontrol edildi · {tarih(gun)}</b><button type="button" className="sessiz" disabled={bekle} onClick={() => void yukle()}>↻ Yenile</button></div>
      {yazar && <p>Doluları kontrol edip onaylayın. Boşları aşağıda toplu yazın.</p>}
      {durum && <div className={`ds-durum dy-mesaj${durum[1] ? ' hata' : ''}`} role="status">{durum[0]}</div>}
      <div className="dy-kartlar">
        {sirali.map((d) => {
          const g = gon(d.id), l = satir(d.id).filter((x) => x.dolu), acilis = g || satir(d.id).some((x) => x.devir_gun)
          return (
            <section key={d.id} className={`ds-kart${g ? ' tamam' : ''}`}>
              <div className="dy-bas"><h2>{d.tur === 'ana' ? `${d.ad} (araç dışı)` : d.ad}</h2>{g ? <span className="saat">✓ {saat(g.zaman)}</span> : <span className="yok">{acilis ? 'Kontrol edilmedi' : 'Açılış fişi yok'}</span>}</div>
              {l.length ? <table><thead><tr><th>Ürün</th><th>Dolu</th></tr></thead><tbody>{l.map((x) => <tr key={x.urun_id}><td>{x.ad}</td><td className={x.dolu < 0 ? 'eksi' : undefined}>{x.dolu}</td></tr>)}</tbody></table> : <p>Dolu yok.</p>}
              {yazar && acilis && <div className="dy-islem">
                <button type="button" className={g ? 'ikinci' : undefined} disabled={bekle} onClick={() => tikle(d, g)}>{g ? 'Geri Al' : '✓ Doğru'}</button>
                <button type="button" className="ikinci" disabled={bekle} onClick={() => { setDurum(null); setDuzelt(d) }}>Düzelt</button>
              </div>}
            </section>
          )
        })}
        <section className="ds-kart">
          <h2>Boşlar (bütün ana depo)</h2>
          <table><thead><tr><th>Tüp</th><th>Boş</th></tr></thead><tbody>{BOYLAR.map((b) => <tr key={b}><td>{boyAd(b)}</td><td>{yazar
            ? <input type="text" inputMode="numeric" autoComplete="off" aria-label={`Ana depo ${boyAd(b)} boş`} className={v.bos[b] != null || yazi[b] != null ? 'kayitli' : undefined} placeholder={String(bosTop(b))} value={yazi[b] ?? (v.bos[b] != null ? String(bosTop(b)) : '')} onFocus={(e) => e.target.select()} onChange={(e) => { setDurum(null); setYazi((x) => ({ ...x, [b]: e.target.value })) }} />
            : bosTop(b)}</td></tr>)}</tbody></table>
          {yazar && <div className="dy-islem"><button type="button" disabled={bekle || yanlis || !Object.keys(yazi).length} onClick={() => void bosKaydet()}>Boşları Kaydet</button></div>}
        </section>
      </div>
    </div>
  )
}
