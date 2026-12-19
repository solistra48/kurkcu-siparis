import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, sureYaz } from '../lib/format'
import { bugunTR, kalanDk, molada, molaSn, type Mola } from '../lib/mola'
import { Pencere } from './MusteriIslemleri'

const dkOnce = (t: string) => Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 60000))

// Ofisten yemeğe çıkarma: bütün plasiyerler, kim kaç dakika önce çıktı, kaç siparişi bekliyor
export default function MolaPencere({ kapat }: { kapat: () => void }) {
  const [pl, setPl] = useState<{ id: number; ad: string }[] | null>(null)
  const [molalar, setMolalar] = useState<Mola[]>([])
  const [bekleyen, setBekleyen] = useState<Record<number, number>>({})
  const [hata, setHata] = useState('')
  const [mesgul, setMesgul] = useState<number | null>(null)
  const [, setTik] = useState(0)
  const yukle = useCallback(async () => {
    const [m, b] = await Promise.all([
      sb.from('yemek_molasi').select('id, plasiyer_id, basladi, bitis, bitti').or(`gun.eq.${bugunTR()},bitti.is.null`).order('basladi', { ascending: false }),
      sb.from('siparis').select('plasiyer_id').eq('mola_bekliyor', true).eq('ileri_bekliyor', true).in('durum', ['yeni', 'yolda'])])
    if (m.error) { setHata(hataMetni(m.error)); return }
    setMolalar((m.data ?? []) as Mola[])
    const s: Record<number, number> = {}
    for (const x of (b.data ?? []) as { plasiyer_id: number }[]) s[x.plasiyer_id] = (s[x.plasiyer_id] ?? 0) + 1
    setBekleyen(s)
  }, [])
  useEffect(() => {
    sb.from('plasiyer').select('id, ad').eq('aktif', true).neq('tur', 'arac').order('ad').then(({ data, error }) => { if (error) setHata(hataMetni(error)); setPl(data ?? []) })
    void yukle()
    const t = setInterval(() => { setTik((x) => x + 1); void yukle() }, 15_000)
    const k = sb.channel('mola-pencere').on('postgres_changes', { event: '*', schema: 'public', table: 'yemek_molasi' }, () => void yukle()).subscribe()
    return () => { clearInterval(t); sb.removeChannel(k) }
  }, [yukle])
  const yap = async (id: number, is: 'basla' | 'iptal') => {
    setMesgul(id); setHata('')
    const { error } = await sb.rpc(`yemek_molasi_${is}`, { p_plasiyer: id })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) }
    await yukle(); setMesgul(null)
  }
  const suren = (id: number) => molalar.find((m) => m.plasiyer_id === id && molada(m))
  const sirali = [...(pl ?? [])].sort((a, b) => Number(!!suren(b.id)) - Number(!!suren(a.id)))
  return (
    <Pencere genis baslik="Yemek molası" kapat={kapat}>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!pl ? <p>Yükleniyor…</p> : (
        <div style={{ maxHeight: '65vh', overflow: 'auto' }}>
          <table className="liste">
            <thead><tr><th>Plasiyer</th><th>Durum</th><th>Bekleyen sipariş</th><th /></tr></thead>
            <tbody>{sirali.map((p) => {
              const m = suren(p.id), hepsi = molalar.filter((x) => x.plasiyer_id === p.id), once = hepsi.filter((x) => !molada(x) && molaSn(x) >= 60).reverse(), kalan = kalanDk(hepsi)
              return (
                <tr key={p.id} style={m ? { background: '#FFF4E5' } : undefined}>
                  <td><b>{p.ad}</b></td>
                  <td>{m ? <><b style={{ color: '#B45309' }}>🍽 {dkOnce(m.basladi) < 1 ? 'Şimdi çıktı' : `${sureYaz(dkOnce(m.basladi))} önce çıktı`}</b><br /><small>{saat(m.basladi)} – {saat(m.bitis)}</small></> : <span className="soluk">Çalışıyor</span>}
                    {once.length > 0 && <div className="soluk kucuk">Bugün: {once.map((x) => `${saat(x.basladi)}–${saat(x.bitti ?? x.bitis)} (${Math.floor(molaSn(x) / 60)} dk)`).join(', ')}{m ? '' : kalan < 1 ? ' · 1 saati doldu' : ` · kalan ${kalan} dk`}</div>}</td>
                  <td>{bekleyen[p.id] ? <b>{bekleyen[p.id]}</b> : ''}</td>
                  <td style={{ textAlign: 'right' }}>{m
                    ? <button className="dugme" disabled={mesgul != null} onClick={() => yap(p.id, 'iptal')}>Molayı iptal et</button>
                    : <button className="dugme ana" disabled={mesgul != null} onClick={() => (kalan >= 1 || confirm(`${p.ad} bugünkü 1 saatlik molasını kullandı. Yine de 1 saat daha yemeğe çıksın mı?`)) && yap(p.id, 'basla')}>Yemeğe çıkar</button>}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      )}
      <small className="soluk">Mola günde toplam 1 saattir; iptal edip yeniden çıkan kalan süresini kullanır. Bu sürede attığınız siparişler bekler, süre dolunca ya da mola iptal edilince sırayla plasiyere düşer.</small>
    </Pencere>
  )
}
