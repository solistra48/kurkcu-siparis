import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih } from '../lib/format'
import './emanet.css'

export type EmanetSatir = { musteri_id: number; urun_id: number; urun: string; emanette: number; son_tarih: string | null; son_plasiyer: string | null; son_depo: number | null }
export const EMANET_DEGISTI = 'emanet-degisti'
export const emanetYaz = (l: EmanetSatir[]) => l.map((x) => `${x.emanette} × ${x.urun}`).join(', ')

// Müşterilerde kalan boş tüp ve damacanalar (müşteri no → liste)
export function useEmanetler(idler: (number | null | undefined)[]) {
  const [l, setL] = useState<Record<number, EmanetSatir[]>>({})
  const anahtar = [...new Set(idler.filter((x): x is number => !!x))].sort((a, b) => a - b).join(',')
  const yukle = useCallback(async () => {
    if (!anahtar) return setL({})
    const { data, error } = await sb.from('musteri_emanet').select('musteri_id, urun_id, urun, emanette, son_tarih, son_plasiyer, son_depo').in('musteri_id', anahtar.split(',').map(Number)).gt('emanette', 0)
    if (error) { hataKaydet(error); return }
    const y: Record<number, EmanetSatir[]> = {}
    for (const x of (data ?? []) as EmanetSatir[]) (y[x.musteri_id] ??= []).push(x)
    setL(y)
  }, [anahtar])
  useEffect(() => { void yukle(); addEventListener(EMANET_DEGISTI, yukle); return () => removeEventListener(EMANET_DEGISTI, yukle) }, [yukle])
  return l
}

type Kalem = { id: number; ad: string; en: number; adet: number; not?: string }
// Telefonda altta, bilgisayarda ortada açılan küçük pencere: her ürünün yanında − adet +
function AdetPencere({ baslik, aciklama, kalemler, yaz, dugme, hata, bekle, bitir, kapat, mobil, children }: {
  baslik: string; aciklama: string; kalemler: Kalem[] | null; yaz: (id: number, n: number) => void; dugme: string; hata: string; bekle: boolean; bitir: () => void; kapat: () => void; mobil?: boolean; children?: React.ReactNode
}) {
  return (
    <div className={mobil ? 'm-perde' : 'pencere-arka'} onClick={kapat}>
      <div className={`${mobil ? 'm-kart-alt' : 'pencere'} emanet-pencere`} role="dialog" aria-label={baslik} onClick={(e) => e.stopPropagation()}>
        <b style={{ fontSize: 18 }}>{baslik}</b>
        <span>{aciklama}</span>
        {!kalemler ? <p>Yükleniyor…</p> : !kalemler.length ? <p>Bu siparişte boşu dönen ürün yok.</p> : kalemler.map((k) => (
          <div key={k.id} className={`emanet-kalem${k.adet ? ' secili' : ''}`}>
            <span><b>{k.ad}</b>{k.not && <small>{k.not}</small>}</span>
            <span className="emanet-adet"><button type="button" aria-label={`${k.ad} azalt`} disabled={k.adet <= 0} onClick={() => yaz(k.id, k.adet - 1)}>−</button><b aria-label={`${k.ad} adedi`}>{k.adet}</b><button type="button" aria-label={`${k.ad} artır`} disabled={k.adet >= k.en} onClick={() => yaz(k.id, k.adet + 1)}>+</button></span>
          </div>
        ))}
        {children}
        {hata && <div className={mobil ? 'm-uyari kirmizi' : 'uyari kirmizi'}>{hata}</div>}
        <div className="emanet-dugmeler"><button type="button" className={mobil ? 'm-dugme-ince' : 'dugme'} onClick={kapat}>Vazgeç</button><button type="button" className={mobil ? 'm-dugme-buyuk yesil' : 'dugme ana'} disabled={bekle} onClick={bitir}>{bekle ? 'Kaydediliyor…' : dugme}</button></div>
      </div>
    </div>
  )
}

// Müşteride emanet varsa çıkan uyarı; "Emaneti aldım" ile geri alınır
export function EmanetUyari({ l, ad, mobil }: { l?: EmanetSatir[]; ad: string; mobil?: boolean }) {
  const [acik, setAcik] = useState(false)
  if (!l?.length) return null
  return <>
    <div className={`emanet-uyari${mobil ? ' mobil' : ''}`} role="alert">
      <span>{l.map((x) => <span key={x.urun_id} className="emanet-satir">⚠ <b>{x.emanette} adet {x.urun} emanet bırakıldı.</b> {tarih(x.son_tarih)}{x.son_plasiyer ? ` · ${x.son_plasiyer}` : ''}</span>)}</span>
      <button type="button" onClick={() => setAcik(true)}>Emaneti Aldım</button>
    </div>
    {acik && <EmanetAl l={l} ad={ad} mobil={mobil} kapat={() => setAcik(false)} />}
  </>
}

export function EmanetAl({ l, ad, mobil, kapat }: { l: EmanetSatir[]; ad: string; mobil?: boolean; kapat: () => void }) {
  const [adet, setAdet] = useState<Record<number, number>>(() => Object.fromEntries(l.map((x) => [x.urun_id, x.emanette])))
  const [depolar, setDepolar] = useState<{ id: number; ad: string }[]>([])
  const [depo, setDepo] = useState<number | ''>(l[0]?.son_depo ?? '')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  useEffect(() => { if (!mobil) sb.from('depo').select('id, ad').eq('aktif', true).eq('sayim_disi', false).order('id').then(({ data }) => setDepolar(data ?? [])) }, [mobil])
  const bitir = async () => {
    setBekle(true); setHata('')
    const { error } = await sb.rpc('emanet_al', { p_musteri: l[0].musteri_id, p: Object.entries(adet).map(([u, n]) => ({ urun_id: Number(u), adet: n })), p_depo: depo || null })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    dispatchEvent(new Event(EMANET_DEGISTI)); kapat()
  }
  return <AdetPencere baslik="Emaneti Aldım" aciklama={`${ad} · kaç tane aldıysanız onu bırakın.`} dugme="✓ Aldım" hata={hata} bekle={bekle} bitir={bitir} kapat={kapat} mobil={mobil}
    kalemler={l.map((x) => ({ id: x.urun_id, ad: x.urun, en: x.emanette, adet: adet[x.urun_id] ?? 0, not: `müşteride ${x.emanette} tane` }))} yaz={(id, n) => setAdet((a) => ({ ...a, [id]: n }))}>
    {!mobil && <label className="alan">Hangi depoya girecek?<select className="giris-kutu" value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')}><option value="">Seçin</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>}
  </AdetPencere>
}

// Teslimden sonra: hangi tüpün ya da damacananın boşu müşteride kaldı
export function EmanetBirak({ siparis, ad, mobil, kapat, bitti }: { siparis: number; ad: string; mobil?: boolean; kapat: () => void; bitti: () => void }) {
  const [k, setK] = useState<(Kalem & { ilk: number })[] | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  useEffect(() => {
    sb.from('siparis_satir').select('id, bos_alinan, emanet, urun:urun_id(ad, bos_doner)').eq('siparis_id', siparis).order('id').then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
      const l = ((data ?? []) as unknown as { id: number; bos_alinan: number; emanet: number; urun: { ad: string; bos_doner: boolean } | null }[]).filter((x) => x.urun?.bos_doner)
        .map((x) => ({ id: x.id, ad: x.urun!.ad, en: Number(x.bos_alinan) + Number(x.emanet), adet: Number(x.emanet), ilk: Number(x.emanet) }))
      setK(l.length === 1 && !l[0].adet && l[0].en === 1 ? [{ ...l[0], adet: 1 }] : l) // tek seçenek varsa işaretli gelir
    })
  }, [siparis])
  const bitir = async () => {
    const d = (k ?? []).filter((x) => x.adet !== x.ilk)
    if (!d.length) { setHata('Emanet kalan ürünün adedini + ile yazın.'); return }
    setBekle(true); setHata('')
    const { error } = await sb.rpc('emanet_birak', { p_siparis: siparis, p: d.map((x) => ({ satir_id: x.id, adet: x.adet })) })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    dispatchEvent(new Event(EMANET_DEGISTI)); bitti()
  }
  return <AdetPencere baslik="Emanet Kaldı" aciklama={`${ad} · boşu müşteride kalan ürünü seçin.`} dugme="✓ Kaydet" hata={hata} bekle={bekle} bitir={bitir} kapat={kapat} mobil={mobil} kalemler={k}
    yaz={(id, n) => { setHata(''); setK((l) => l?.map((x) => (x.id === id ? { ...x, adet: n } : x)) ?? l) }} />
}
