import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih, tl } from '../lib/format'
import { pdfIndir, type Borclu } from '../lib/borclu'
import { bugunIst } from '../lib/depoKuyruk'
import Ekstre from './Ekstre'
import SagPanel from './SagPanel'

type S = { liste_id: number; tahsilatci: string; gonderildi: string; notu: string | null; musteri_id: number; ad: string; gsm: string | null; semt: string | null; bakiye: number; hazir: boolean; alinan: number; son_odeme: string | null; satir_notu?: string | null }

// Ana sayfa: tahsilatçının gönderdiği liste. Faturası çıkan tiklenir, satır yeşile döner; liste verilince kapatılır.
export default function TahsilatciKutusu() {
  const [l, setL] = useState<S[]>([])
  const [hata, setHata] = useState('')
  const [ekstre, setEkstre] = useState<S | null>(null)
  const yukle = useCallback(async () => {
    const { data, error } = await sb.rpc('tahsilat_listeleri')
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setHata(''); setL((data ?? []) as S[]) }
  }, [])
  useEffect(() => { void yukle(); const t = setInterval(() => { if (!document.hidden) void yukle() }, 60000); return () => clearInterval(t) }, [yukle])
  const islem = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) { hataKaydet(error); setHata(hataMetni(error)) } void yukle() }
  const tik = (x: S) => { setL((e) => e.map((y) => (y === x ? { ...y, hazir: !y.hazir } : y))); void islem(sb.from('tahsilat_listesi_satir').update({ hazir: !x.hazir }).eq('liste_id', x.liste_id).eq('musteri_id', x.musteri_id)) }
  if (hata) return <aside className="kart soz-kutu"><div className="uyari kirmizi">{hata}</div></aside>
  return (
    <>
      {[...new Set(l.map((x) => x.liste_id))].map((id) => {
        const s = l.filter((x) => x.liste_id === id), b = s[0], hazir = s.filter((x) => x.hazir).length
        const pdf = () => void pdfIndir(s.map((x): Borclu => ({ musteri_id: x.musteri_id, ad: x.ad, gsm: x.gsm, bakiye: Number(x.bakiye), semt: x.semt, plasiyer_id: null, son_odeme: x.son_odeme })), `tahsilat-listesi-${bugunIst()}`, `TAHSİLAT LİSTESİ`)
        return (
          <SagPanel key={id} ad="Tahsilat listesi" ozet={`${tarih(b.gonderildi)} ${saat(b.gonderildi)} · ${hazir} / ${s.length} fatura hazır`} renk={hazir === s.length ? 'yesil' : undefined} anahtar="panel:tahsilat">
            {b.notu && <p className="soluk" style={{ margin: 0 }}>{b.notu}</p>}
            {s.map((x) => (
              <div key={x.musteri_id} className={`tl-satir ${x.hazir ? 'hazir' : ''}`}>
                <input type="checkbox" checked={x.hazir} onChange={() => tik(x)} aria-label={`${x.ad} faturası hazır`} />
                <button onClick={() => setEkstre(x)} title="Ekstresini aç"><b>{x.ad}</b><small>{[x.semt, Number(x.alinan) > 0 && `${tl(x.alinan)} ödedi`].filter(Boolean).join(' · ')}</small>{x.satir_notu && <small className="tl-not">Not: {x.satir_notu}</small>}</button>
                <b className="tutar">{tl(x.bakiye)}</b>
                <button className="cikar" aria-label={`${x.ad} listeden çıkar`} onClick={() => confirm(`${x.ad} listeden çıkarılsın mı?`) && void islem(sb.from('tahsilat_listesi_satir').delete().eq('liste_id', id).eq('musteri_id', x.musteri_id))}>✕</button>
              </div>
            ))}
            <div className="soz-toplam"><span>Toplam</span><b>{tl(s.reduce((t, x) => t + Number(x.bakiye), 0))}</b></div>
            <div style={{ display: 'flex', gap: 6 }}><button className="dugme" style={{ flex: 1 }} onClick={pdf}>PDF</button>
              <button className="dugme ana" style={{ flex: 2 }} onClick={() => confirm(`Tahsilat listesi kapatılsın mı? Faturaları verdiyseniz kapatın; yeni liste gönderebilir.`) && void islem(sb.from('tahsilat_listesi').update({ kapandi: new Date().toISOString() }).eq('id', id))}>Verdim, listeyi kapat</button></div>
          </SagPanel>
        )
      })}
      {ekstre && <Ekstre musteri={{ id: ekstre.musteri_id, ad: ekstre.ad, soyad: null }} telefon={ekstre.gsm} kapat={() => setEkstre(null)} />}
    </>
  )
}
