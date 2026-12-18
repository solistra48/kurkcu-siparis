import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat } from '../lib/format'
import { molada, useMolalar } from '../lib/mola'

// Ana menüdeki yemek molası düğmesi: basınca 1 saat sipariş düşmez, sonra biriken siparişler sırayla gelir.
export default function YemekMolasi({ plasiyer }: { plasiyer: number }) {
  const { liste, yukle } = useMolalar()
  const [mesgul, setMesgul] = useState(false)
  const [hata, setHata] = useState('')
  const [bekleyen, setBekleyen] = useState(0)
  const [, setTik] = useState(0)
  const m = liste?.find((x) => x.plasiyer_id === plasiyer)
  const acik = molada(m)
  const bitis = m?.bitis
  const say = useCallback(async () => {
    if (!bitis) return
    const { count } = await sb.from('siparis').select('id', { count: 'exact', head: true }).eq('plasiyer_id', plasiyer).eq('ileri_bekliyor', true).eq('ileri_otomatik', true).in('durum', ['yeni', 'yolda']).lte('ileri_tarih', bitis)
    setBekleyen(count ?? 0)
  }, [plasiyer, bitis])
  useEffect(() => {
    if (!acik) return
    void say()
    const t = setInterval(() => { setTik((x) => x + 1); void say() }, 15_000)
    return () => clearInterval(t)
  }, [acik, say])
  const basla = async () => {
    setMesgul(true); setHata('')
    const { error } = await sb.rpc('yemek_molasi_basla', { p_plasiyer: plasiyer })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) }
    await yukle(); setMesgul(false)
  }
  if (!liste) return null
  return (
    <div className="m-mola-kutu">
      {acik ? (
        <div className="m-mola acik" role="status">
          <b>🍽 Afiyet olsun :)</b>
          <span>Siparişler {saat(bitis!)}'den sonra gelmeye başlar.</span>
          {bekleyen > 0 && <span>Size gönderilecek {bekleyen} sipariş var.</span>}
        </div>
      ) : <button className="m-mola" disabled={mesgul} onClick={basla}>🍽 Yemek molasındayım</button>}
      {hata && <div className="m-uyari kirmizi" style={{ marginTop: 6 }}>{hata}</div>}
    </div>
  )
}
