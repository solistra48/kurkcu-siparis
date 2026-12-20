import { Fragment, useMemo, useState, type KeyboardEvent, type RefObject } from 'react'

type Urun = { id: number; kod: string | null; ad: string; grup: string | null }
const buyuk = (v: string) => v.toLocaleUpperCase('tr-TR')

// Depo fişi ve açılış fişindeki "Stok Ara": yazıp Enter'a basınca ya da listeden seçince ürün fişe eklenir
export default function FisStokAra<U extends Urun>({ kutu, urunler, ekli, sec, yazi }: { yazi?: (u: U, ekli: boolean) => string; kutu: RefObject<HTMLInputElement | null>; urunler: U[]; ekli: number[]; sec: (u: U) => void }) {
  const [ara, setAra] = useState('')
  const [acik, setAcik] = useState(false)
  const [vurgu, setVurgu] = useState(0)
  // Arama boşken stoktaki bütün ürünler listelenir (önce tüp, sonra su); yazınca isim ve stok koduna bakılır
  const bulunan = useMemo(() => {
    const k = buyuk(ara).trim().split(/\s+/).filter(Boolean)
    return k.length ? urunler.filter((u) => k.every((x) => buyuk(`${u.kod ?? ''} ${u.ad}`).includes(x))) : urunler
  }, [ara, urunler])
  const ekle = (u: U) => { setAra(''); setAcik(false); setVurgu(0); sec(u) }
  const aramaTusu = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAcik(true); if (bulunan.length) setVurgu((v) => (v + (e.key === 'ArrowDown' ? 1 : bulunan.length - 1)) % bulunan.length) }
    if (e.key === 'Enter' && bulunan[vurgu]) { e.preventDefault(); ekle(bulunan[vurgu]) }
    if (e.key === 'Escape') setAcik(false)
  }
  return (
      <div className="k-fis-ara">
        <div style={{ position: 'relative', width: 380 }}>
          <input ref={kutu} className="k-kutu" placeholder="Stok Ara: ürün adı ya da kodu" aria-label="Stok Ara" autoComplete="off" value={ara} onFocus={() => setAcik(true)} onBlur={() => setAcik(false)} onChange={(e) => { setAra(e.target.value); setVurgu(0); setAcik(true) }} onKeyDown={aramaTusu} />
          {acik && <div className="k-sonuclar k-stok" onMouseDown={(e) => e.preventDefault()}>
            {bulunan.map((u, i) => (
              <Fragment key={u.id}>
                {u.grup !== bulunan[i - 1]?.grup && <div className="k-stok-grup">{u.grup}</div>}
                <button className={i === vurgu ? 'vurgu' : ''} ref={(e) => { if (i === vurgu) e?.scrollIntoView({ block: 'nearest' }) }} onClick={() => ekle(u)}><b>{u.kod}</b> {u.ad}{yazi ? <i>{yazi(u, ekli.includes(u.id))}</i> : ekli.includes(u.id) && <i>✓ fişte</i>}</button>
              </Fragment>
            ))}
            {!bulunan.length && <p>Bu isimde stok yok.</p>}
          </div>}
        </div>
      </div>
  )
}
