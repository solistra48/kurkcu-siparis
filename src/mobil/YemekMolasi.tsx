import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat } from '../lib/format'
import { molada, useMolalar } from '../lib/mola'

// Ana menüdeki yemek molası düğmesi: günde bir kez, 1 saat. Bu sürede siparişler düşmez, mola bitince hepsi birden gelir.
export default function YemekMolasi({ plasiyer, siparislereGit }: { plasiyer: number; siparislereGit: () => void }) {
  const { liste, yukle } = useMolalar()
  const [soru, setSoru] = useState<'' | 'basla' | 'bitir'>('')
  const [mesgul, setMesgul] = useState(false)
  const [hata, setHata] = useState('')
  const [bekleyen, setBekleyen] = useState(0)
  const [gelen, setGelen] = useState<number | null>(null)
  const [, setTik] = useState(0)
  const m = liste?.find((x) => x.plasiyer_id === plasiyer)
  const acik = molada(m)
  const say = useCallback(async () => {
    const { count } = await sb.from('siparis').select('id', { count: 'exact', head: true }).eq('plasiyer_id', plasiyer).eq('ileri_bekliyor', true).in('durum', ['yeni', 'yolda'])
      .or(`mola_bekliyor.eq.true,and(ileri_otomatik.eq.true,ileri_tarih.lte."${m?.bitis ?? new Date().toISOString()}")`)
    setBekleyen(count ?? 0)
  }, [plasiyer, m?.bitis])
  useEffect(() => {
    if (!acik) return
    void say()
    const t = setInterval(() => { setTik((x) => x + 1); void say() }, 15_000)
    return () => clearInterval(t)
  }, [acik, say])
  const yap = async (is: 'basla' | 'bitir') => {
    setMesgul(true); setHata('')
    const { data, error } = await sb.rpc(is === 'basla' ? 'yemek_molasi_basla' : 'yemek_molasi_bitir', { p_plasiyer: plasiyer })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setSoru(''); if (is === 'bitir') setGelen(Number(data) || 0) }
    await yukle(); setMesgul(false)
  }
  if (!liste) return null
  const dk = acik ? Math.max(1, Math.ceil((new Date(m!.bitis).getTime() - Date.now()) / 60000)) : 0
  return (
    <div className="m-mola-kutu">
      {acik ? (
        <div className="m-mola acik" role="status">
          <b>🍽 Afiyet olsun :)</b>
          <span>Molanız {saat(m!.bitis)}'de bitiyor · {dk} dk kaldı</span>
          <span>{bekleyen ? `Mola bitince size gönderilecek ${bekleyen} sipariş var.` : 'Şu an bekleyen sipariş yok.'}</span>
          <button onClick={() => { setHata(''); setSoru('bitir') }}>Molayı bitir</button>
        </div>
      ) : !m ? <button className="m-mola" onClick={() => { setHata(''); setSoru('basla') }}>🍽 Yemek molasındayım</button>
        : <div className="m-mola-bitti">Yemek molası bitti ({saat(m.basladi)} – {saat(m.bitti ?? m.bitis)}){!!gelen && <> · <button onClick={siparislereGit}>{gelen} sipariş geldi</button></>}</div>}
      {soru && (
        <div className="m-perde" onClick={() => setSoru('')}>
          <div className="m-kart-alt" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yemek molası">
            <b style={{ fontSize: 18 }}>{soru === 'basla' ? 'Yemek molası başlasın mı?' : 'Mola bitsin mi?'}</b>
            <span>{soru === 'basla' ? 'Günde bir kez, 1 saat. Bu sürede size yeni sipariş düşmez, mola bitince hepsi birden gelir. Elinizdeki siparişler listede kalır.' : 'Kalan süre sonra kullanılamaz. Bekleyen siparişler hemen gelir.'}</span>
            {hata && <div className="m-uyari kirmizi">{hata}</div>}
            <button className="m-dugme-buyuk" disabled={mesgul} onClick={() => yap(soru)}>{soru === 'basla' ? 'Molayı başlat' : 'Molayı bitir'}</button>
            <button className="m-dugme-ince" onClick={() => setSoru('')}>Vazgeç</button>
          </div>
        </div>
      )}
    </div>
  )
}
