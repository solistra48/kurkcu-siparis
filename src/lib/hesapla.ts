// "14+6", "20-3" gibi basit hesapları kabul eder; geçersizse null
export function hesapla(metin: string): number | null {
  const s = metin.replace(/\s/g, '')
  if (!s) return null
  if (!/^\d+([+-]\d+)*$/.test(s)) return null
  const n = s.split(/(?=[+-])/).reduce((t, p) => t + Number(p), 0)
  return n >= 0 && n <= 100000 ? n : null
}

// Para kutuları: "500+1.000+250,50" ya da sonu açık "500+1000+". Boşsa null, anlaşılmazsa NaN
export function paraTopla(metin: string): number | null {
  const s = metin.replace(/[\s₺]/g, '').replace(/[+-]+$/, '')
  if (!s) return null
  const p = s.split(/(?=[+-])/)
  if (!p.every((x) => /^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(x))) return NaN
  return Math.round(p.reduce((t, x) => t + Number(x.replace(/\./g, '').replace(',', '.')), 0) * 100) / 100
}
