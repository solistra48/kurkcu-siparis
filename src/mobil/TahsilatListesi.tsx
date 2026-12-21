import { Fragment, useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, telefonGoster, tarih, tl } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { sonHali, sonHaliYaz } from '../lib/gonder'
import { useTaslak } from '../lib/useTaslak'

type M = { musteri_id: number; ad: string; gsm: string | null; semt: string | null; adres: string | null; bakiye: number | null; soz: string | null; secili: boolean; hazir: boolean; notu?: string | null }
const sade = (s: string) => s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')

// Tahsilatçı gideceği borçluları işaretler ve merkeze gönderir; merkez faturaları hazırlar. Gönderilen çıkarılamaz, yenisi eklenebilir.
export default function TahsilatListesi() {
  const [l, setL] = useState<M[] | null>(null)
  const [isaret, setIsaret, sil] = useTaslak<number[]>(`tahsilatSecim:${bugunIst()}`, [])
  const [notlar, setNotlar, notSil] = useTaslak<Record<string, string>>(`tahsilatNot:${bugunIst()}`, {})
  const [ara, setAra] = useState('')
  const [semt, setSemt] = useState('')
  const [yalniz, setYalniz] = useState(false)
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => {
    const { data, error } = await sb.rpc('tahsilat_musterileri')
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]); setL((e) => e ?? sonHali<M[]>('borclular')); return }
    sonHaliYaz('borclular', data)
    const g = bugunIst(), once = (x: M) => (x.soz && x.soz <= g ? 0 : 1)
    setL(((data ?? []) as M[]).sort((a, b) => once(a) - once(b) || Number(b.bakiye ?? 0) - Number(a.bakiye ?? 0)))
  }, [])
  useEffect(() => { void yukle(); const t = setInterval(() => { if (!document.hidden) void yukle() }, 60000); return () => clearInterval(t) }, [yukle])
  const yeni = (l ?? []).filter((x) => !x.secili && isaret.includes(x.musteri_id)), giden = (l ?? []).filter((x) => x.secili)
  const k = sade(ara).split(/\s+/).filter(Boolean), semtler = [...new Set((l ?? []).map((x) => x.semt ?? ''))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'))
  const gorunen = (l ?? []).filter((x) => (!semt || x.semt === semt) && (!yalniz || x.secili || isaret.includes(x.musteri_id)) && k.every((q) => sade(`${x.ad} ${x.adres ?? ''} ${x.gsm ?? ''}`).includes(q)))
  const gonder = async () => {
    if (!yeni.length) return
    setBekle(true)
    const { error } = await sb.rpc('tahsilat_listesi_notlu_gonder', { p_musteriler: yeni.map((x) => x.musteri_id), p_notlar: Object.fromEntries(yeni.map((x) => [x.musteri_id, (notlar[x.musteri_id] ?? '').trim()]).filter(([, n]) => n)) })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]); return }
    setMesaj(['yesil', `${yeni.length} müşteri merkeze gönderildi.`]); sil(); notSil(); void yukle()
  }
  if (!l) return mesaj ? <div className={`m-uyari ${mesaj[0]}`}>{mesaj[1]}</div> : <p className="m-bos">Yükleniyor…</p>
  return (
    <>
      {mesaj && <div className={`m-uyari ${mesaj[0]}`} onClick={() => setMesaj(null)}>{mesaj[1]}</div>}
      <input className="m-secim" value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Müşteri ara" aria-label="Müşteri ara" />
      <div className="m-tl-suz">
        <select className="m-secim" value={semt} onChange={(e) => setSemt(e.target.value)} aria-label="Semt"><option value="">Bütün semtler</option>{semtler.map((s) => <option key={s}>{s}</option>)}</select>
        <button className={`m-dugme-ince ${yalniz ? 'acik' : ''}`} onClick={() => setYalniz((y) => !y)}>{yalniz ? 'Hepsini göster' : `Seçtiklerim (${giden.length + yeni.length})`}</button>
      </div>
      <div className="m-tablo">
        {gorunen.map((x) => {
          const sec = x.secili || isaret.includes(x.musteri_id)
          return (
            <Fragment key={x.musteri_id}>
            <label className={`m-tsatir m-tl ${x.secili ? 'giden' : sec ? 'sec' : ''}`}>
              <input type="checkbox" checked={sec} disabled={x.secili} onChange={() => setIsaret(sec ? isaret.filter((i) => i !== x.musteri_id) : [...isaret, x.musteri_id])} />
              <div><b>{x.ad}</b><small>{[x.semt, x.gsm && telefonGoster(x.gsm)].filter(Boolean).join(' · ')}</small>
                {x.soz && <small style={{ color: x.soz <= bugunIst() ? '#B91C1C' : undefined, fontWeight: 700 }}>{x.soz === bugunIst() ? 'Bugün ödeyecek' : x.soz < bugunIst() ? `${tarih(x.soz)} günü ödeyecekti` : `${tarih(x.soz)} günü ödeyecek`}</small>}
                {x.secili && <small style={{ color: '#15803D', fontWeight: 700 }}>{x.hazir ? '✓ Faturası hazır' : 'Merkeze gönderildi'}</small>}
                {x.secili && x.notu && <small className="m-tl-notu">Not: {x.notu}</small>}</div>
              <div className="sag"><b>{x.bakiye == null ? '' : tl(x.bakiye)}</b></div>
            </label>
            {sec && !x.secili && <div className="m-tl-not"><input value={notlar[x.musteri_id] ?? ''} maxLength={300} onChange={(e) => setNotlar({ ...notlar, [x.musteri_id]: e.target.value })} placeholder="Not yaz (isteğe bağlı)" aria-label={`${x.ad} için not`} /></div>}
            </Fragment>
          )
        })}
        {!gorunen.length && <p className="m-bos">Müşteri bulunamadı.</p>}
      </div>
      <div className="m-alt-bar"><button className="m-dugme-buyuk yesil" disabled={!yeni.length || bekle} onClick={gonder}>{bekle ? 'Gönderiliyor…' : yeni.length ? `Gönder (${yeni.length} müşteri)` : 'Müşteri işaretleyin'}</button></div>
    </>
  )
}
