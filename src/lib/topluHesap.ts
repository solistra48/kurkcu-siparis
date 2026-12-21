// Birkaç günün hesabı birlikte alınınca para en eski günden başlayarak günlere dağıtılır; eksik ya da fazla en son günde kalır
export type AcikGun = { gun: string; nakit: number; masraf: number; kart: Record<string, number> }
export type GunPayi = { gun: string; olmasi: number; tutar: number; fark: number; kart: Record<string, number> | null; kart_fark: number }
const kr = (n: number) => Math.round(n * 100)
const topla = (l: number[]) => l.reduce((a, b) => a + b, 0)

// Kuruş üzerinden: her gün olması gerekeni kadar alır, kalan son güne yazılır
const dagit = (toplam: number, gerekli: number[]) => {
  let kalan = toplam
  return gerekli.map((g, i) => { const x = i === gerekli.length - 1 ? kalan : Math.max(0, Math.min(kalan, g)); kalan -= x; return x })
}

// kart null ise kart kontrol edilmez; yazılan bankalar gelir, yazılmayan 0 sayılır
export function gunlereDagit(gunler: AcikGun[], nakit: number, kart: Record<string, number> | null): GunPayi[] {
  const l = [...gunler].sort((a, b) => a.gun.localeCompare(b.gun))
  const paylar = Object.entries(kart ?? {}).map(([id, v]) => [id, dagit(kr(v), l.map((g) => kr(g.kart[id] ?? 0)))] as const)
  const kf = l.map((g, i) => (kart ? topla(paylar.map(([, p]) => p[i])) - topla(Object.values(g.kart).map(kr)) : 0))
  // Kart fişi sistemden azsa o tutar nakit alınmış demektir
  const olmasi = l.map((g, i) => kr(g.nakit) - kr(g.masraf) - kf[i])
  const n = dagit(kr(nakit), olmasi)
  return l.map((g, i) => ({ gun: g.gun, olmasi: olmasi[i] / 100, tutar: n[i] / 100, fark: (n[i] - olmasi[i]) / 100, kart: kart ? Object.fromEntries(paylar.map(([id, p]) => [id, p[i] / 100])) : null, kart_fark: kf[i] / 100 }))
}
