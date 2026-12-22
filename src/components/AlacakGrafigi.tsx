import { useEffect, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, tarih } from '../lib/format'

type Nokta = { donem: string; veresiye: number; cariden: number; toplam_alacak: number }
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
const KIRMIZI = 'var(--kirmizi)', YESIL = '#16A34A', LACIVERT = 'var(--baslik)'
const kisa = (x: number) => Math.abs(x) >= 1e6 ? `${(x / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} M` : Math.abs(x) >= 1e3 ? `${(x / 1e3).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} B` : Math.round(x).toLocaleString('tr-TR')
// 4 aralıklı eksen için yuvarlak adım
const adimBul = (aralik: number) => { if (aralik <= 0) return 1; const ham = aralik / 4, k = 10 ** Math.floor(Math.log10(ham)); return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find((m) => m * k >= ham) ?? 10) * k }

// Verilen veresiye (kırmızı) ve eski borçtan toplanan (yeşil) çubuklar; çizgi: dönem sonunda piyasadaki toplam alacak
export default function AlacakGrafigi({ bas, bit, plasiyer }: { bas: string; bit: string; plasiyer: number | null }) {
  const [veri, setVeri] = useState<Nokta[] | null>(null)
  const [secili, setSecili] = useState<number | null>(null)
  const kutu = useRef<HTMLDivElement>(null)
  const [genislik, setGenislik] = useState(900)
  useEffect(() => {
    const el = kutu.current; if (!el) return
    const ro = new ResizeObserver(([e]) => setGenislik(Math.max(300, Math.round(e.contentRect.width))))
    ro.observe(el); return () => ro.disconnect()
  }, [veri])
  useEffect(() => {
    setVeri(null); setSecili(null)
    sb.rpc('alacak_seyri', { p_bas: bas, p_bit: bit, p_plasiyer: plasiyer }).then(({ data, error }) => {
      if (error) hataKaydet(error)
      setVeri(((data ?? []) as Nokta[]).map((d) => ({ ...d, veresiye: Number(d.veresiye), cariden: Number(d.cariden), toplam_alacak: Number(d.toplam_alacak) })))
    })
  }, [bas, bit, plasiyer])
  if (!veri) return <div className="kart"><p>Grafik yükleniyor…</p></div>
  if (!veri.length) return null
  const aylik = veri.length > 1 && veri[1].donem.slice(8) === '01' && veri[0].donem.slice(8) === '01' && veri.length <= 24 && bit.slice(0, 7) !== bas.slice(0, 7) && Date.parse(bit) - Date.parse(bas) > 62 * 864e5
  const etiket = (d: string) => aylik ? `${AYLAR[Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}` : d.slice(8, 10)
  const dar = genislik < 560
  const W = genislik, H = dar ? 240 : 300, sol = dar ? 40 : 56, sagB = dar ? 46 : 64, ust = 16, alt = 30
  const gw = W - sol - sagB, gh = H - ust - alt
  const ustCubuk = adimBul(Math.max(1, ...veri.map((d) => Math.max(d.veresiye, d.cariden)))) * 4
  // Alacak çizgisi kendi en düşük-en yüksek aralığında çizilir ki değişim görünsün
  const lMin = Math.min(...veri.map((d) => d.toplam_alacak)), lMax = Math.max(...veri.map((d) => d.toplam_alacak))
  const lAdim = adimBul((lMax - lMin) || Math.max(1, Math.abs(lMax) * 0.1))
  const cizgiMin = Math.floor(lMin / lAdim) * lAdim - (lMax === lMin ? lAdim * 2 : 0)
  const cizgiUst = cizgiMin + lAdim * 4 >= lMax ? cizgiMin + lAdim * 4 : cizgiMin + adimBul(lMax - cizgiMin) * 4
  const adim = gw / veri.length, cw = Math.max(2, Math.min(18, adim * 0.36))
  const yC = (v: number) => ust + gh - (v / ustCubuk) * gh
  const yL = (v: number) => ust + gh - ((v - cizgiMin) / (cizgiUst - cizgiMin || 1)) * gh
  const x = (i: number) => sol + adim * i + adim / 2
  const etiketAdim = Math.ceil(veri.length / (dar ? 7 : 16))
  const toplamV = veri.reduce((t, d) => t + d.veresiye, 0), toplamC = veri.reduce((t, d) => t + d.cariden, 0)
  const ilk = veri[0].toplam_alacak - veri[0].veresiye + veri[0].cariden, son = veri[veri.length - 1].toplam_alacak
  const s = secili != null ? veri[secili] : null
  return (
    <div className="kart">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>Piyasadaki alacak büyüyor mu, eriyor mu?</h2>
        <span style={{ fontWeight: 700, color: son > ilk ? KIRMIZI : YESIL }}>
          Toplam alacak {tl(ilk)} → {tl(son)} ({son > ilk ? '▲ büyüdü' : son < ilk ? '▼ eridi' : 'değişmedi'} {tl(Math.abs(son - ilk))})
        </span>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
        <span><i style={{ display: 'inline-block', width: 12, height: 12, background: KIRMIZI, borderRadius: 2, marginRight: 6 }} />Verilen veresiye ({tl(toplamV)})</span>
        <span><i style={{ display: 'inline-block', width: 12, height: 12, background: YESIL, borderRadius: 2, marginRight: 6 }} />Eski borçtan toplanan ({tl(toplamC)})</span>
        <span><i style={{ display: 'inline-block', width: 16, height: 3, background: LACIVERT, verticalAlign: 'middle', marginRight: 6 }} />Piyasadaki toplam alacak (sağ eksen)</span>
      </div>
      <div ref={kutu} style={{ width: '100%' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Veresiye, tahsilat ve toplam alacak grafiği" onMouseLeave={() => setSecili(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((o) => (
          <g key={o}>
            <line x1={sol} x2={W - sagB} y1={ust + gh * (1 - o)} y2={ust + gh * (1 - o)} stroke="var(--cizgi)" />
            <text x={sol - 6} y={ust + gh * (1 - o) + 4} textAnchor="end" fontSize="11" fill="var(--soluk)">{kisa(ustCubuk * o)}</text>
            <text x={W - sagB + 6} y={ust + gh * (1 - o) + 4} fontSize="11" fill={LACIVERT} fontWeight="600">{kisa(cizgiMin + (cizgiUst - cizgiMin) * o)}</text>
          </g>
        ))}
        {veri.map((d, i) => (
          <g key={d.donem} onMouseEnter={() => setSecili(i)} onClick={() => setSecili(i)}>
            <rect x={sol + adim * i} y={ust} width={adim} height={gh} fill={secili === i ? 'var(--zemin2)' : 'transparent'} />
            <rect x={x(i) - cw - 1} y={yC(d.veresiye)} width={cw} height={Math.max(0, ust + gh - yC(d.veresiye))} fill={KIRMIZI} rx="2" />
            <rect x={x(i) + 1} y={yC(d.cariden)} width={cw} height={Math.max(0, ust + gh - yC(d.cariden))} fill={YESIL} rx="2" />
            {i % etiketAdim === 0 && <text x={x(i)} y={H - 12} textAnchor="middle" fontSize="11" fill="var(--soluk)">{etiket(d.donem)}</text>}
          </g>
        ))}
        <polyline points={veri.map((d, i) => `${x(i)},${yL(d.toplam_alacak)}`).join(' ')} fill="none" stroke={LACIVERT} strokeWidth="2.5" strokeLinejoin="round" pointerEvents="none" />
        {veri.map((d, i) => <circle key={i} cx={x(i)} cy={yL(d.toplam_alacak)} r={secili === i ? 5 : veri.length > 40 || dar ? 0 : 3} fill={LACIVERT} pointerEvents="none" />)}
      </svg>
      </div>
      <div style={{ minHeight: 22, fontSize: 14 }}>
        {s ? <span><b>{aylik ? `${AYLAR[Number(s.donem.slice(5, 7)) - 1]} ${s.donem.slice(0, 4)}` : tarih(s.donem)}:</b> veresiye <b style={{ color: KIRMIZI }}>{tl(s.veresiye)}</b> · eski borçtan toplanan <b style={{ color: YESIL }}>{tl(s.cariden)}</b> · dönem sonu toplam alacak <b>{tl(s.toplam_alacak)}</b></span>
          : <span className="soluk">Ayrıntı için bir güne / aya dokunun. Kırmızı çubuk yeşilden uzunsa o gün alacak büyümüştür.</span>}
      </div>
    </div>
  )
}
