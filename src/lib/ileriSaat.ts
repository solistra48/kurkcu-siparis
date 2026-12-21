export const iki = (n: number) => String(n).padStart(2, '0')
const gunYaz = (d: Date) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`
export const yerel = (d: Date) => `${gunYaz(d)}T${iki(d.getHours())}:${iki(d.getMinutes())}`
export const dkSonra = (dk: number) => yerel(new Date(Date.now() + dk * 60_000))
export const gunEkle = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return gunYaz(d) }
export const gunAdi = (z: string) => new Date(z).toLocaleDateString('tr-TR', { weekday: 'long' })
export const para = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const gecmis = (v: string) => !(new Date(v).getTime() > Date.now())
