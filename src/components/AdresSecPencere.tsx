import { useEffect, useRef, useState } from 'react'
import { adSoyad, tarih, tl } from '../lib/format'
import type { SiparisDurumu } from '../lib/useSiparis'
import Tel from './Tel'

type P = { s: SiparisDurumu; numara: string | null; aktif: boolean; sec: (id: number) => void; duzenle: (id: number) => void; yeni: () => void; kapat: () => void }
// Birden çok adresi olan müşteri açılınca gelir. Kimin aradığı en üstte büyük yazar; satıra tıklanır ya da sıra numarasına basılır.
export default function AdresSecPencere({ s, numara, aktif, sec, duzenle, yeni, kapat }: P) {
  const m = s.musteri!
  const son = s.gecmis.find((g) => g.adres_id != null && m.adresler.some((a) => a.id === g.adres_id)) // son siparişin gittiği adres en üstte
  const liste = [...m.adresler].sort((a, b) => Number(b.id === son?.adres_id) - Number(a.id === son?.adres_id) || Number(b.varsayilan) - Number(a.varsayilan) || a.id - b.id)
  const [i, setI] = useState(() => Math.max(0, s.adresSor ? 0 : liste.findIndex((a) => a.id === s.adresId)))
  const kutu = useRef<HTMLDivElement>(null)
  useEffect(() => { if (aktif) kutu.current?.focus() }, [aktif])
  const tus = (e: React.KeyboardEvent) => {
    const n = liste.length, no = Number(e.key)
    if (e.key === 'Escape') kapat()
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setI((x) => (x + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
    else if (e.key === 'Enter' && e.target === kutu.current) sec(liste[i].id)
    else if (no >= 1 && no <= n) sec(liste[no - 1].id)
    else return
    e.preventDefault(); e.stopPropagation()
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="as-pencere" role="dialog" aria-label="Adres seç" ref={kutu} tabIndex={-1} onKeyDown={tus} onClick={(e) => e.stopPropagation()}>
        <header>
          <div><h2>{adSoyad(m)}</h2>
            <p>{numara && <span><Tel no={numara} /></span>}{m.mava_kodu && <span>Müş. No {m.mava_kodu}</span>}{m.grup && <span>{m.grup.ad}</span>}
              {s.bakiye != null && <span className={Number(s.bakiye) > 0 ? 'borc' : ''}>{Number(s.bakiye) < 0 ? `${tl(-s.bakiye)} alacaklı` : `Bakiye ${tl(s.bakiye)}`}</span>}
              {!m.cari_verilir && <span className="borc">Cari verilmez</span>}{!m.aktif && <span className="borc">PASİF</span>}</p></div>
          <button onClick={kapat} aria-label="Kapat">✕</button>
        </header>
        <div className="as-liste">
          <table>
            <thead><tr><th></th><th>ADRES ADI</th><th>ADRES</th><th>SEMT</th><th>PLASİYER</th><th></th></tr></thead>
            <tbody>{liste.map((a, k) => (
              <tr key={a.id} className={k === i ? 'secili' : ''} ref={(e) => { if (k === i) e?.scrollIntoView({ block: 'nearest' }) }} onMouseEnter={() => setI(k)} onClick={() => sec(a.id)}>
                <td><b className="as-no">{k + 1}</b></td>
                <td><b>{a.tip || '—'}</b>{a.id === son?.adres_id && <small className="as-son">Son sipariş {tarih(son.olusturuldu)}</small>}{!s.adresSor && a.id === s.adresId && <small>Seçili</small>}</td>
                <td>{a.metin || <span className="borc">Adres yazılmamış</span>}{a.tarif && <small>{a.tarif}</small>}</td>
                <td>{a.semt?.ad ?? '—'}{(a.mahalle || a.sokak) && <small>{[a.mahalle?.ad !== a.semt?.ad && a.mahalle?.ad, a.sokak && `${a.sokak.ad} sok.`].filter(Boolean).join(' · ')}</small>}</td>
                <td>{s.plasiyerler.find((p) => p.id === a.semt?.plasiyer_id)?.ad ?? '—'}</td>
                <td><button className="k-btn beyaz" onClick={(e) => { e.stopPropagation(); duzenle(a.id) }} aria-label={`${k + 1}. adresi düzelt`}>✎ Düzelt</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <footer><button className="k-btn turuncu" onClick={yeni}>+ Yeni Adres</button><span>Satıra tıklayın ya da {liste.length === 2 ? '1 veya 2' : `1–${Math.min(9, liste.length)}`} tuşuna basın.</span></footer>
      </div>
    </div>
  )
}
