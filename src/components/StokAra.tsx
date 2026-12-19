import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './stokAra.css'

// Ürünü yazarak ya da listeden tıklayarak bulma; ok tuşları ve Enter'la klavyeden de seçilir.
export type StokUrun = { id: number; kod: string | null; ad: string }
// "sisman" yazınca ŞİŞMAN da bulunsun
const sade = (s: string) => s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')
export const stokBul = <T extends StokUrun>(l: T[], q: string) => {
  const k = sade(q).split(/\s+/).filter(Boolean)
  // Kelime başı tutanlar önce: "2 kg" yazınca 2 KG, 12 KG'den önce gelsin
  const puan = (u: T) => { const w = sade(u.ad).split(/[\s.()]+/); return k.reduce((n, x) => n + (w.includes(x) ? 2 : w.some((y) => y.startsWith(x)) ? 1 : 0), 0) }
  return l.filter((u) => { const m = `${sade(u.ad)} ${u.kod ?? ''}`; return k.every((x) => m.includes(x)) }).map((u, i) => ({ u, i, p: puan(u) })).sort((a, b) => b.p - a.p || a.i - b.i).map((x) => x.u)
}

export default function StokAra({ urunler, secili, sec, kutuRef, sonra }: {
  urunler: StokUrun[]; secili: number | ''; sec: (id: number) => void; kutuRef?: (e: HTMLInputElement | null) => void
  sonra: () => void // seçilince adet kutusuna geçmek için
}) {
  const [ara, setAra] = useState<string | null>(null) // null: yazılmıyor, seçili ürünün adı görünür
  const [vurgu, setVurgu] = useState(-1) // -1: henüz yazılmadı/ok tuşuna basılmadı, Enter ilk ürünü yanlışlıkla seçmesin
  const [yer, setYer] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null)
  const kutu = useRef<HTMLInputElement | null>(null)
  const ad = urunler.find((u) => u.id === secili)?.ad ?? ''
  const bulunan = stokBul(urunler, ara ?? '')
  const ac = () => {
    const r = kutu.current!.getBoundingClientRect(), alt = innerHeight - r.bottom - 12, ust = r.top - 12, asagi = alt >= 220 || alt >= ust
    setYer({ left: r.left, width: r.width, ...(asagi ? { top: r.bottom + 2 } : { bottom: innerHeight - r.top + 2 }), maxHeight: Math.min(300, asagi ? alt : ust) })
  }
  const kapat = () => { setYer(null); setAra(null); setVurgu(-1) }
  // Pencere kaydırılırsa liste kutunun altında kalsın
  const acik = !!yer
  useEffect(() => {
    if (!acik) return
    const f = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.sa-liste'))) ac() }
    addEventListener('scroll', f, true); addEventListener('resize', f)
    return () => { removeEventListener('scroll', f, true); removeEventListener('resize', f) }
  }, [acik])
  const al = (u: StokUrun) => { sec(u.id); kapat(); setTimeout(sonra) }
  const tus = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!acik) { ac(); return }
      setVurgu((v) => Math.max(0, Math.min(bulunan.length - 1, v + (e.key === 'ArrowDown' ? 1 : -1))))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (secili && ara === null && vurgu < 0) { kapat(); sonra() }
      else if (acik && bulunan[vurgu]) al(bulunan[vurgu])
      else if (!acik) ac()
    } else if (e.key === 'Escape' && acik) { e.stopPropagation(); kapat() }
  }
  return (
    <>
      <input ref={(e) => { kutu.current = e; kutuRef?.(e) }} className="giris-kutu sa-kutu" placeholder="Stok Ara" aria-label="Stok Ara" autoComplete="off" role="combobox" aria-expanded={acik}
        value={ara ?? ad} onFocus={(e) => { e.target.select(); ac() }} onClick={() => !acik && ac()} onBlur={kapat} onKeyDown={tus}
        onChange={(e) => { setAra(e.target.value); setVurgu(e.target.value.trim() ? 0 : -1); if (!acik) ac() }} />
      {yer && createPortal(
        <div className="sa-liste" style={yer} role="listbox" onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.stopPropagation()}>
          {bulunan.map((u, i) => <button type="button" key={u.id} role="option" aria-selected={i === vurgu} tabIndex={-1} className={i === vurgu ? 'vurgu' : undefined} ref={(e) => { if (i === vurgu) e?.scrollIntoView({ block: 'nearest' }) }} onClick={() => al(u)}>{u.ad}</button>)}
          {!bulunan.length && <p>Bu isimde ürün yok.</p>}
        </div>, document.body)}
    </>
  )
}
