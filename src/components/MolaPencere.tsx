import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, sureYaz } from '../lib/format'
import { bugunTR, kalanDk, molada, molaSn, type Mola } from '../lib/mola'
import { Pencere } from './MusteriIslemleri'

const dkOnce = (t: string) => Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 60000))

// Ofisten yemeğe çıkarma: bütün plasiyerler, kim kaç dakika önce çıktı, kaç siparişi bekliyor
const simdi = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(11, 16)
const anla = (s: string) => new Date(`${bugunTR()}T${s}:00+03:00`)

export default function MolaPencere({ kapat }: { kapat: () => void }) {
  const [pl, setPl] = useState<{ id: number; ad: string }[] | null>(null)
  const [molalar, setMolalar] = useState<Mola[]>([])
  const [bekleyen, setBekleyen] = useState<Record<number, number>>({})
  const [hata, setHata] = useState('')
  const [mesgul, setMesgul] = useState<number | null>(null)
  const [cikis, setCikis] = useState<{ id: number; saat: string } | null>(null) // Yemeğe çıkar'a basılan plasiyer ve çıkış saati
  const [, setTik] = useState(0)
  const yukle = useCallback(async () => {
    const [m, b] = await Promise.all([
      sb.from('yemek_molasi').select('id, plasiyer_id, basladi, bitis, bitti').or(`gun.eq.${bugunTR()},bitti.is.null`).order('basladi', { ascending: false }),
      sb.from('siparis').select('plasiyer_id').eq('mola_bekliyor', true).eq('ileri_bekliyor', true).in('durum', ['yeni'])])
    if (m.error) { setHata(hataMetni(m.error)); return }
    setMolalar((m.data ?? []) as Mola[])
    const s: Record<number, number> = {}
    for (const x of (b.data ?? []) as { plasiyer_id: number }[]) s[x.plasiyer_id] = (s[x.plasiyer_id] ?? 0) + 1
    setBekleyen(s)
  }, [])
  useEffect(() => {
    sb.from('plasiyer').select('id, ad').eq('aktif', true).eq('tur', 'plasiyer').order('ad').then(({ data, error }) => { if (error) setHata(hataMetni(error)); setPl(data ?? []) })
    void yukle()
    const t = setInterval(() => { setTik((x) => x + 1); void yukle() }, 15_000)
    const k = sb.channel('mola-pencere').on('postgres_changes', { event: '*', schema: 'public', table: 'yemek_molasi' }, () => void yukle()).subscribe()
    return () => { clearInterval(t); sb.removeChannel(k) }
  }, [yukle])
  const iptal = async (id: number) => {
    setMesgul(id); setHata('')
    const { error } = await sb.rpc('yemek_molasi_iptal', { p_plasiyer: id })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) }
    await yukle(); setMesgul(null)
  }
  const kaydet = async () => {
    if (!cikis || mesgul != null) return
    if (!cikis.saat) return setHata('Yemeğe çıkış saatini yazın.')
    if (+anla(cikis.saat) > Date.now()) return setHata('Yemeğe çıkış saati şu andan ileri olamaz.')
    setMesgul(cikis.id); setHata('')
    const { error } = await sb.rpc('yemek_molasi_saatli', { p_plasiyer: cikis.id, p_basladi: anla(cikis.saat).toISOString() })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else setCikis(null)
    await yukle(); setMesgul(null)
  }
  const suren = (id: number) => molalar.find((m) => m.plasiyer_id === id && molada(m))
  const sirali = [...(pl ?? [])].sort((a, b) => Number(!!suren(b.id)) - Number(!!suren(a.id)))
  return (
    <Pencere genis baslik="Yemek Molası" kapat={kapat}>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!pl ? <p>Yükleniyor…</p> : (
        <div style={{ maxHeight: '65vh', overflow: 'auto' }}>
          <table className="liste">
            <thead><tr><th>Plasiyer</th><th>Durum</th><th>Bekleyen sipariş</th><th /></tr></thead>
            <tbody>{sirali.map((p) => {
              const m = suren(p.id), hepsi = molalar.filter((x) => x.plasiyer_id === p.id), once = hepsi.filter((x) => !molada(x) && molaSn(x) >= 60).reverse(), kalan = kalanDk(hepsi)
              const sec = !m && cikis?.id === p.id ? cikis : null, son = sec?.saat ? new Date(+anla(sec.saat) + (kalan < 1 ? 60 : kalan) * 60000) : null
              return (
                <tr key={p.id} style={m || sec ? { background: 'var(--turuncu-acik)' } : undefined}>
                  <td><b>{p.ad}</b></td>
                  <td>{m ? <><b style={{ color: 'var(--turuncu)' }}>🍽 {dkOnce(m.basladi) < 1 ? 'Şimdi çıktı' : `${sureYaz(dkOnce(m.basladi))} önce çıktı`}</b><br /><small>{saat(m.basladi)} – {saat(m.bitis)}</small></> : <span className="soluk">Çalışıyor</span>}
                    {once.length > 0 && <div className="soluk kucuk">Bugün: {once.map((x) => `${saat(x.basladi)}–${saat(x.bitti ?? x.bitis)} (${Math.floor(molaSn(x) / 60)} dk)`).join(', ')}{m ? '' : kalan < 1 ? ' · 1 saati doldu' : ` · kalan ${kalan} dk`}</div>}
                    {sec && son && <div className="kucuk" style={{ marginTop: 4 }}>{kalan < 1 && 'Bugünkü 1 saatini kullandı, 1 saat daha yazılır. '}{+anla(sec.saat) > Date.now() ? <b style={{ color: 'var(--kirmizi)' }}>Saat şu andan ileri olamaz.</b> : <><b>{sec.saat} – {saat(son.toISOString())}</b>{+son <= Date.now() ? ' · süresi dolmuş, yalnız kayda geçer' : ' · bu saate kadar sipariş düşmez'}</>}</div>}</td>
                  <td>{bekleyen[p.id] ? <b>{bekleyen[p.id]}</b> : ''}</td>
                  <td style={{ textAlign: 'right' }}>{m
                    ? <button className="dugme" disabled={mesgul != null} onClick={() => iptal(p.id)}>Molayı İptal Et</button>
                    : sec ? <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        <input type="time" className="giris-kutu" style={{ width: 160, padding: '8px 10px', fontSize: 18, fontWeight: 700 }} autoFocus value={sec.saat} aria-label={`${p.ad} yemeğe çıkış saati`} onChange={(e) => { setHata(''); setCikis({ id: p.id, saat: e.target.value }) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void kaydet() } }} />
                        <button className="dugme ana" disabled={mesgul != null} onClick={kaydet}>Kaydet</button>
                        <button className="dugme" disabled={mesgul != null} onClick={() => { setHata(''); setCikis(null) }}>Vazgeç</button></span>
                    : <button className="dugme ana" disabled={mesgul != null} onClick={() => { setHata(''); setCikis({ id: p.id, saat: simdi() }) }}>Yemeğe Çıkar</button>}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      )}
      <small className="soluk">Yemeğe çıkar'a basınca o anki saat gelir; düğmeye basmayı unutan için saati çıktığı saate çevirip kaydedin. Mola günde toplam 1 saattir; iptal edip yeniden çıkan kalan süresini kullanır. Bu sürede attığınız siparişler bekler, süre dolunca ya da mola iptal edilince sırayla plasiyere düşer.</small>
    </Pencere>
  )
}
