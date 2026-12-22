import type { AtRule, Declaration, Plugin, Rule } from 'postcss'

// Karanlık mod: CSS'te yazılı her açık renk, derlenirken light-dark(açık, koyu) çiftine çevrilir.
// Yeni bir stil yazarken ayrıca koyu renk düşünmek gerekmez; elle vermek için doğrudan light-dark(...) yazılır.
// Zemin, yazı ve çizgi ayrı çevrilir: beyaz zemin koyu griye, koyu yazı açığa döner; üstünde beyaz yazı olan renkli düğmeler aynı kalır.
type Rol = 'zemin' | 'yazi' | 'cizgi'
type Lch = [number, number, number]
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
function oku(hex: string): Lch {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1)
  const [r, g, b] = [0, 2, 4].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)]
}
function yaz([L, C, h]: Lch): string {
  for (let c = C; ; c *= 0.92) {
    const a = c * Math.cos(h), b = c * Math.sin(h)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    if (c < 0.004 || rgb.every((v) => v > -0.001 && v < 1.001)) return '#' + rgb.map((v) => Math.round(gam(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('')
  }
}
const MAVIMSI = 4.45 // koyu zeminlerin hafif lacivert tonu
const parlak = ([L, C]: Lch) => L > 0.62 && L < 0.9 && C > 0.11 // turuncu, sarı gibi dolu renk

export function koyusu(hex: string, rol: Rol, yaziVar = false): string {
  const [L, C, h] = oku(hex), renkli = C > 0.018
  if (rol === 'zemin') {
    if (L < 0.36) return yaz([0.4, Math.max(C, 0.03), h])
    if (L < 0.62) return hex
    if (parlak([L, C, h])) return yaziVar ? hex : yaz([0.45, C * 0.75, h])
    if (renkli) return yaz([L > 0.9 ? 0.32 : 0.38, Math.min(0.075, C * 1.5), h])
    return yaz([L > 0.95 ? 0.205 + (L - 0.95) * 1 : L > 0.92 ? 0.205 : 0.32, 0.016, MAVIMSI])
  }
  if (rol === 'cizgi') {
    if (C < 0.05 && L < 0.75) return yaz([0.44, 0.02, MAVIMSI])
    if (L > 0.6) return renkli && C > 0.05 ? yaz([0.52, C, h]) : yaz([0.36, 0.018, MAVIMSI])
    return yaz([Math.max(0.55, 1 - L), C, h])
  }
  if (L > 0.72) return hex
  return C > 0.07 ? yaz([0.77, Math.min(C, 0.15), h]) : yaz([L < 0.45 ? 0.92 : 0.76, Math.min(C, 0.02), h])
}

// Sayfa ve başlık geçişleri: koyu modda birbirine yakın tonlar
const gecis = (hex: string) => { const [L, C, h] = oku(hex); return L < 0.45 ? hex : yaz([0.19 + (1 - L) * 0.1, Math.max(C, 0.015), h]) }

const HEX = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|\b(?:white|black)\b/gi
const duz = (r: string) => (/^white$/i.test(r) ? '#ffffff' : /^black$/i.test(r) ? '#000000' : r)
const rolu = (p: string): Rol | null =>
  p.startsWith('--') ? (/zemin|kart|acik|krem|gri|^--z$|lacivert/.test(p) ? 'zemin' : /cizgi|^--k$/.test(p) ? 'cizgi' : 'yazi')
    : /^background/.test(p) ? 'zemin' : /^(border|outline|box-shadow|column-rule)/.test(p) ? 'cizgi' : /^(color|fill|stroke|caret-color|text-decoration|accent-color)/.test(p) ? 'yazi' : null

export default function karanlik(): Plugin {
  const ortak = new Set(['--lacivert', '--lacivert2', '--vurgu', '--mavi', '--yesil', '--turuncu', '--kirmizi', '--ariza'])
  return {
    postcssPlugin: 'karanlik',
    Once(kok) {
      kok.walkDecls((d: Declaration) => {
        const kural = d.parent as Rule
        for (let p = d.parent; p; p = p.parent as typeof p) if (p.type === 'atrule' && (p as AtRule).name === 'media' && /print/.test((p as AtRule).params)) return
        if (/^--.*-dolu$/.test(d.prop) || d.value.includes('light-dark(') || d.value.includes('url(')) return
        const rol = rolu(d.prop); if (!rol) return
        // Aynı değişken hem yazıda hem zeminde kullanılıyor: zeminde koyulaşmış "dolu" hâli geçer
        if (rol === 'zemin' && !d.prop.startsWith('--')) d.value = d.value.replace(/var\((--[\w-]+)\)/g, (t, v) => (ortak.has(v) ? `var(${v}-dolu)` : t))
        if (rol === 'yazi') d.value = d.value.replace(/var\(--lacivert2?\)/g, 'var(--yazi)')
        const yaziDegeri = (kural.nodes ?? []).find((n): n is Declaration => n.type === 'decl' && n.prop === 'color')?.value
        const zeminDegeri = (kural.nodes ?? []).find((n): n is Declaration => n.type === 'decl' && /^background/.test(n.prop))?.value
        // Parlak dolu zemin üstündeki yazı, zeminle birlikte olduğu gibi kalır
        if (rol === 'yazi' && d.prop === 'color') { const z = zeminDegeri?.match(HEX)?.[0]; if (z && parlak(oku(duz(z)))) return }
        const yeni = d.value.replace(HEX, (r) => { const a = duz(r), k = d.value.includes('linear-gradient') && rol === 'zemin' && oku(a)[1] < 0.06 ? gecis(a) : koyusu(a, rol, !!yaziDegeri); return k.toLowerCase() === a.toLowerCase() ? r : `light-dark(${r},${k})` })
        if (yeni !== d.value) d.value = yeni
      })
      // Dolu hâller: iki modda da üstünde beyaz yazı okunur
      kok.walkRules(':root', (r) => {
        for (const n of [...r.nodes]) if (n.type === 'decl' && ortak.has(n.prop)) {
          const a = n.value.match(/#[0-9a-f]{6}/i)?.[0]
          if (a) { const k = koyusu(a, 'zemin', true); n.cloneAfter({ prop: `${n.prop}-dolu`, value: k === a ? a : `light-dark(${a},${k})` }) }
        }
      })
    },
  }
}
karanlik.postcss = true
