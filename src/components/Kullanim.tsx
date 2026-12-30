import { Fragment, useMemo } from 'react'
import { kullanimAciklama, kullanimYaz, ortalamaKullanim } from '../lib/kullanim'
import type { ESatir } from '../lib/ekstre'

// "Ortalama kullanım süresi : Tüp 39 gün | Su 12 gün"
export default function Kullanim({ satirlar, sinif }: { satirlar: ESatir[]; sinif: string }) {
  const l = useMemo(() => ortalamaKullanim(satirlar), [satirlar])
  return <div className={sinif} title={kullanimAciklama(l)}>Ortalama kullanım süresi : {l.length ? l.map((k, i) => <Fragment key={k.ad}>{i > 0 && ' | '}{k.ad} <b>{kullanimYaz(k)}</b></Fragment>) : <b>hesaplanamadı</b>}</div>
}
