import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, sureYaz } from '../lib/format'
import { bugunTR, kalanDk, molada, useMolalar, type Mola } from '../lib/mola'

// Ana menüdeki yemek molası düğmesi: günde toplam 1 saat. Moladayken sipariş düşmez, sonra biriken siparişler sırayla gelir.
export default function YemekMolasi({ plasiyer }: { plasiyer: number }) {
  const { liste, yukle } = useMolalar()
  const [soru, setSoru] = useState<'' | 'basla' | 'iptal'>('')
  const [mesgul, setMesgul] = useState(false)
  const [hata, setHata] = useState('')
  const [bekleyen, setBekleyen] = useState(0)
  const [, setTik] = useState(0)
  const m = liste?.find((x) => x.plasiyer_id === plasiyer)
  const acik = molada(m)
  const [bugunku, setBugunku] = useState<Mola[]>([])
  const bugunYukle = useCallback(() => sb.from('yemek_molasi').select('id, plasiyer_id, basladi, bitis, bitti').eq('gun', bugunTR()).eq('plasiyer_id', plasiyer).then(({ data }) => { if (data) setBugunku(data as Mola[]) }), [plasiyer])
  useEffect(() => { void bugunYukle() }, [bugunYukle, acik, m?.id])
  const kalan = kalanDk(bugunku)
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
  const yap = async (is: 'basla' | 'iptal') => {
    setMesgul(true); setHata('')
    const { error } = await sb.rpc(`yemek_molasi_${is}`, { p_plasiyer: plasiyer })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) }
    setSoru('')
    await Promise.all([yukle(), bugunYukle()]); setMesgul(false)
  }
  if (!liste) return null
  return (
    <div className="m-mola-kutu">
      {acik ? (
        <div className="m-mola acik" role="status">
          <b>🍽 Afiyet olsun :)</b>
          <span>Siparişler {saat(bitis!)}'den sonra gelmeye başlar.</span>
          {bekleyen > 0 && <span>Size gönderilecek {bekleyen} sipariş var.</span>}
          <button onClick={() => setSoru('iptal')}>Molayı iptal et</button>
        </div>
      ) : kalan < 1 ? <button className="m-mola" disabled>🍽 Yemek molası kullanıldı</button>
        : <button className="m-mola" disabled={mesgul} onClick={() => setSoru('basla')}>🍽 Yemek molasındayım{kalan < 60 ? ` (kalan ${sureYaz(kalan)})` : ''}</button>}
      {soru && (
        <div className="m-perde" onClick={() => setSoru('')}>
          <div className="m-kart-alt" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yemek molası">
            <b style={{ fontSize: 19 }}>{soru === 'basla' ? 'Yemeğe çıkmak istiyor musunuz?' : 'Yemek molası iptal edilsin mi?'}</b>
            <span>{soru === 'basla' ? `${kalan >= 60 ? '1 saat' : `Kalan ${sureYaz(kalan)}`} boyunca size yeni sipariş gelmez.` : 'Bekleyen siparişler 1 dakika içinde gelmeye başlar.'}</span>
            <button className="m-dugme-buyuk" disabled={mesgul} onClick={() => yap(soru)}>{soru === 'basla' ? 'Evet, yemeğe çıkıyorum' : 'Evet, iptal et'}</button>
            <button className="m-dugme-ince" onClick={() => setSoru('')}>Vazgeç</button>
          </div>
        </div>
      )}
      {hata && <div className="m-uyari kirmizi" style={{ marginTop: 6 }}>{hata}</div>}
    </div>
  )
}
