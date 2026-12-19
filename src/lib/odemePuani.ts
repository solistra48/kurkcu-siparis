import { gunu, type ESatir } from './ekstre'

// Müşterinin ödeme puanı (100 üzerinden). CariAnaliz programıyla aynı kurallar:
// zamanında ödeme 30, ortalama gecikme 25, vadesi geçen borç 20, düzen 15, gidişat 10; karşılıksız çek, protesto, icra -10.
export const VADE = 30
export type Puan = { puan: number; harf: string; ad: string; renk: string; ozet: string; satirlar: { ad: string; puan: number; en: number; yazi: string }[] }
const GUN = 864e5
const kurus = (n: number) => Math.round(Number(n) * 100)
const fark = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / GUN)
const tl = (k: number) => `${(k / 100).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} ₺`
const sinif = (p: number): [string, string, string] => p >= 85 ? ['A', 'Çok iyi', '#16A34A'] : p >= 70 ? ['B', 'İyi', '#65A30D'] : p >= 55 ? ['C', 'Takip edin', '#D97706'] : p >= 40 ? ['D', 'Riskli', '#EA580C'] : ['E', 'Çok riskli', '#DC2626']

// l: en yeni üstte. Yeterli hareket yoksa null
export function odemePuani(l: ESatir[], bugun: string, vade = VADE): Puan | null {
  if (!l.length) return null
  type Satis = { gun: string; tutar: number; kalan: number; parca: { k: number; gun: number; tarih: string }[]; devir?: boolean }
  const satislar: Satis[] = [], odemeler: { gun: string; kalan: number; para: boolean }[] = []
  const devir = kurus(l[0].bakiye) - l.reduce((t, s) => t + kurus(s.borc) - kurus(s.alacak), 0), ilk = gunu(l[l.length - 1])
  if (devir > 0) satislar.push({ gun: ilk, tutar: devir, kalan: devir, parca: [], devir: true }); else if (devir < 0) odemeler.push({ gun: ilk, kalan: -devir, para: false })
  for (let i = l.length - 1; i >= 0; i--) {
    if (kurus(l[i].borc) > 0) satislar.push({ gun: gunu(l[i]), tutar: kurus(l[i].borc), kalan: kurus(l[i].borc), parca: [], devir: l[i].islem === 'Devir' })
    if (kurus(l[i].alacak) > 0) odemeler.push({ gun: gunu(l[i]), kalan: kurus(l[i].alacak), para: l[i].islem === 'Tahsilat' && l[i].odeme !== 'indirim' })
  }
  const kapat = (o: (typeof odemeler)[0], s: Satis) => {
    const k = Math.min(o.kalan, s.kalan); if (k <= 0) return
    o.kalan -= k; s.kalan -= k
    if (o.para) s.parca.push({ k, gun: Math.max(0, fark(s.gun, o.gun)), tarih: o.gun })
  }
  // Aynı gün ödenen satış peşindir; kalan para en eski borca gider. Eski bir alacak, sonraki peşin alışverişi geç ödenmiş göstermesin
  const gunluk = new Map<string, Satis[]>()
  for (const s of satislar) if (!s.devir) gunluk.set(s.gun, [...(gunluk.get(s.gun) ?? []), s])
  for (const o of odemeler) for (const s of gunluk.get(o.gun) ?? []) kapat(o, s)
  let bas = 0
  for (const o of odemeler) for (let i = bas; i < satislar.length && o.kalan > 0; i++) { if (satislar[i].kalan) kapat(o, satislar[i]); else if (i === bas) bas++ }

  const sinir = new Date(Date.parse(bugun) - 730 * GUN).toISOString().slice(0, 10)
  let son = satislar.filter((s) => !s.devir && s.gun >= sinir)
  if (son.length < 3) son = satislar.filter((s) => !s.devir)
  const acik = satislar.filter((s) => s.kalan > 0 && fark(s.gun, bugun) > vade), borc = satislar.reduce((t, s) => t + s.kalan, 0)
  if (son.length < 3) return null

  // Ödenen ve vadesi geçip ödenmeyen tutarlar
  let toplam = 0, zamaninda = 0, gecikme = 0, gunTop = 0, odenen = 0
  for (const s of son) {
    for (const p of s.parca) { toplam += p.k; odenen += p.k; gunTop += p.k * p.gun; if (p.gun <= vade) zamaninda += p.k; else gecikme += p.k * (p.gun - vade) }
    const g = fark(s.gun, bugun); if (s.kalan && g > vade) { toplam += s.kalan; gecikme += s.kalan * (g - vade) }
  }
  if (!toplam && !acik.length) return null
  const oran = toplam ? zamaninda / toplam : 0, ortGec = toplam ? gecikme / toplam : 0, ortGun = odenen ? gunTop / odenen : null

  const gecen = acik.reduce((t, s) => t + s.kalan, 0), enEski = acik.length ? Math.max(...acik.map((s) => fark(s.gun, bugun))) : 0
  const sure = Math.max(1, Math.min(24, fark(son[0].gun, bugun) / 30)), aylik = son.reduce((t, s) => t + s.tutar, 0) / sure
  const agir = gecen ? Math.min(1, gecen / Math.max(1, aylik * 2)) * 0.5 + Math.min(1, enEski / 180) * 0.5 : 0

  // Son 12 ayda borçlu geçirdiği aylar: kaçında ödeme var
  const bakiyeler = new Map<string, number>(), odemeAylari = new Set<string>()
  for (let i = l.length - 1; i >= 0; i--) { bakiyeler.set(gunu(l[i]).slice(0, 7), kurus(l[i].bakiye)); if (l[i].islem === 'Tahsilat' && l[i].odeme !== 'indirim') odemeAylari.add(gunu(l[i]).slice(0, 7)) }
  let onceki = devir, borclu = 0, odeyen = 0
  const aylar: string[] = []
  for (let d = new Date(`${ilk.slice(0, 7)}-01`); d.toISOString().slice(0, 7) <= bugun.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) aylar.push(d.toISOString().slice(0, 7))
  const on2 = new Set(aylar.slice(-12))
  for (const a of aylar) { const b = bakiyeler.get(a) ?? onceki; if (on2.has(a) && onceki > 0 && (a !== bugun.slice(0, 7) || odemeAylari.has(a))) { borclu++; if (odemeAylari.has(a)) odeyen++ } onceki = b }
  const sonOdeme = odemeler.filter((o) => o.para).pop()?.gun ?? null, susan = borc > 0 ? fark(sonOdeme ?? ilk, bugun) : 0
  const duzen = (borclu ? odeyen / borclu : 1) * (borc > 0 && susan > vade + 30 ? Math.max(0, 1 - (susan - vade - 30) / 120) : 1)

  // Son 90 günün ödeme süresi, öncesine göre
  const ort = (f: (t: string) => boolean) => { let k = 0, g = 0; for (const s of son) for (const p of s.parca) if (f(p.tarih)) { k += p.k; g += p.k * p.gun } return k ? g / k : null }
  const s90 = new Date(Date.parse(bugun) - 90 * GUN).toISOString().slice(0, 10), yeni = ort((t) => t >= s90), eski = ort((t) => t < s90)
  const artis = yeni != null && eski != null ? yeni - eski : yeni == null && borc > 0 && susan > 90 ? 20 : 0
  const gidis = Math.max(0, Math.min(1, 1 - Math.max(0, artis) / 20))

  const kotu = l.filter((x) => /karşılıksız|protesto|icra/i.test(x.aciklama ?? '')).length
  const satirlar = [
    { ad: 'Zamanında ödeme', puan: 30 * oran, en: 30, yazi: `Tutarın %${Math.round(oran * 100)} kadarı ${vade} gün içinde ödenmiş` },
    { ad: 'Ortalama gecikme', puan: 25 * (1 - Math.min(1, ortGec / 60)), en: 25, yazi: ortGun == null ? 'Ödeme yok' : ortGun < 1 ? 'Peşin ödüyor' : `Ortalama ${Math.round(ortGun)} günde ödüyor` },
    { ad: 'Vadesi geçen borç', puan: 20 * (1 - agir), en: 20, yazi: gecen ? `${tl(gecen)}, en eskisi ${enEski} gün` : 'Yok' },
    { ad: 'Ödeme düzeni', puan: 15 * duzen, en: 15, yazi: borclu ? `Borçlu olduğu ${borclu} ayın ${odeyen} tanesinde ödemiş` : 'Borç biriktirmiyor' },
    { ad: 'Son 3 ayın gidişi', puan: 10 * gidis, en: 10, yazi: artis > 5 ? 'Ödemeler yavaşlıyor' : artis < -5 ? 'Ödemeler hızlanıyor' : 'Aynı' },
    ...(kotu ? [{ ad: 'Karşılıksız çek, protesto, icra', puan: -10 * kotu, en: 0, yazi: `${kotu} kayıt` }] : []),
  ].map((x) => ({ ...x, puan: Math.round(x.puan) }))
  const puan = Math.max(0, Math.min(100, satirlar.reduce((t, x) => t + x.puan, 0))), [harf, ad, renk] = sinif(puan)
  const ozet = gecen ? `${tl(gecen)} vadesi geçti` : ortGun != null && ortGun < 1 ? 'peşin ödüyor' : ortGun != null ? `ort. ${Math.round(ortGun)} günde ödüyor` : ''
  return { puan, harf, ad, renk, ozet, satirlar }
}
