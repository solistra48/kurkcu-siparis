// "14+6", "20-3" gibi basit hesapları kabul eder; geçersizse null
export function hesapla(metin: string): number | null {
  const s = metin.replace(/\s/g, '')
  if (!s) return null
  if (!/^\d+([+-]\d+)*$/.test(s)) return null
  const n = s.split(/(?=[+-])/).reduce((t, p) => t + Number(p), 0)
  return n >= 0 && n <= 100000 ? n : null
}
