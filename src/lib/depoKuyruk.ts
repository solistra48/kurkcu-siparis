import { sb } from './supabase'
import { hataMetni } from './format'

// Gönderilemeyen depo raporları telefonda bekler, bağlantı gelince kendiliğinden gider. Aynı gün ve depo için yalnız sonuncusu kalır.
export type Rapor = { gun: string; depo_id: number; islem_var: boolean; islem_notu: string | null; satirlar: { urun_id: number; dolu?: number; bos?: number }[]; no: string; hata?: string }
const anahtar = (uid: string) => `depoKuyruk:${uid}`
export const bugunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)
export const oku = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null } catch { return null } }
export const yaz = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* yer yoksa saklanmaz */ } }
export const kuyruk = (uid: string) => (oku<Rapor[]>(anahtar(uid)) ?? []).filter((r) => r.gun >= bugunIst(6))
const degistir = (uid: string, f: (l: Rapor[]) => Rapor[]) => yaz(anahtar(uid), f(kuyruk(uid)))
export const kuyrugaEkle = (uid: string, r: Rapor) => degistir(uid, (l) => [...l.filter((x) => x.gun !== r.gun || x.depo_id !== r.depo_id), r])
export const kuyruktanAl = (uid: string, no: string) => degistir(uid, (l) => l.filter((x) => x.no !== no))

let sira: Promise<unknown> = Promise.resolve()
// Sunucunun reddettiği rapor işaretlenir, bağlantı hatasında hepsi bekler
export function kuyrukGonder(uid: string, hatalilar = false): Promise<{ giden: string[]; hata: string | null }> {
  const is = sira.then(async () => {
    const giden: string[] = []
    for (const r of kuyruk(uid).filter((x) => hatalilar || !x.hata)) {
      const { no, hata: _, ...p } = r
      const { error } = await sb.rpc('depo_sayim_gonder', { p })
      if (!error) { giden.push(no); kuyruktanAl(uid, no); continue }
      if (!error.code) return { giden, hata: 'Bağlantı kurulamadı.' }
      if (/^(PGRST3|08|53|57)/.test(error.code)) return { giden, hata: hataMetni(error) }
      degistir(uid, (l) => l.map((x) => (x.no === no ? { ...x, hata: hataMetni(error) } : x)))
    }
    return { giden, hata: null }
  })
  sira = is.catch(() => {})
  return is.then((s) => { if (s.giden.length) dispatchEvent(new Event('depo-kuyruk')); return s })
}

// Ofiste yazılıp gönderilmeyen adet ve tutarlar bu bilgisayarda taslak kalır; sonu tarih olan anahtarlardan 8 günden eskiler atılır
export const sayimTaslagi = (depo: number, gun: string) => `ofisTaslak:sayim:${depo}:${gun}`
export const hesapTaslagi = (plasiyer: number, gun: string) => `ofisTaslak:hesap:${plasiyer}:${gun}`
export const sil = (k: string) => { try { localStorage.removeItem(k) } catch { /* yoksa sorun değil */ } }
export const eskiTaslaklariAt = () => { try { Object.keys(localStorage).filter((k) => k.startsWith('ofisTaslak:') && k.slice(-10) < bugunIst(8)).forEach(sil) } catch { /* okunamazsa kalsın */ } }
