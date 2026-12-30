import { useEffect, useRef } from 'react'

export type SagTikYer = { x: number; y: number }

// Satıra sağ tıklayınca fare ucunda açılan küçük menü; dışarı tıklayınca, kaydırınca ya da Esc ile kapanır
export default function SagTik({ yer, baslik, secenekler, kapat }: { yer: SagTikYer; baslik: string; secenekler: { ad: string; yap: () => void; kapali?: boolean }[]; kapat: () => void }) {
  const kutu = useRef<HTMLDivElement>(null)
  const son = useRef(kapat)
  useEffect(() => { son.current = kapat })
  useEffect(() => {
    kutu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    const dis = (e: Event) => { if (!kutu.current?.contains(e.target as Node)) son.current() }
    const tus = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); son.current() } }
    const git = () => son.current()
    document.addEventListener('pointerdown', dis, true); document.addEventListener('scroll', git, true); document.addEventListener('keydown', tus, true); addEventListener('blur', git); addEventListener('resize', git)
    return () => { document.removeEventListener('pointerdown', dis, true); document.removeEventListener('scroll', git, true); document.removeEventListener('keydown', tus, true); removeEventListener('blur', git); removeEventListener('resize', git) }
  }, [])
  return (
    <div ref={kutu} className="k-sagtik" role="menu" aria-label={baslik} style={{ left: Math.max(4, Math.min(yer.x, innerWidth - 290)), top: Math.max(4, Math.min(yer.y, innerHeight - 50 - secenekler.length * 42)) }} onContextMenu={(e) => e.preventDefault()}>
      <b>{baslik}</b>
      {secenekler.map((s) => <button key={s.ad} type="button" role="menuitem" disabled={s.kapali} onClick={() => { kapat(); s.yap() }}>{s.ad}</button>)}
    </div>
  )
}
