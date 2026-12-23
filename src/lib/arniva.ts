// Arniva dükkân ağında çalışır; program ona bu bilgisayardaki aktarıcı (araclar/arniva-aktarici) üzerinden ulaşır. Şifre aktarıcıda durur, buraya gelmez.
const ADRES = 'http://127.0.0.1:8791'
export const AKTARICI_AYAR = `${ADRES}/`

export type ACari = { id: string; kodu: string; adi: string; unvan: string; vno: string }
export type AStok = { id: string; kodu: string; adi: string; kdv: number | null; birim_id: string }
export type ASube = { id: string; adi: string; merkez: boolean }
export type AKasa = { id: string; kodu: string; adi: string; doviz: string; varsayilan: boolean }
export type ABanka = { id: string; kodu: string; adi: string; doviz: string; pos: boolean; sirket_karti: boolean }
// kasalar / bankalar: Arniva API'sinin tahsilat bölümü olan sürümünde dolu gelir
export type AVeri = { firma: string; cariler: ACari[]; stoklar: AStok[]; subeler: ASube[]; kasalar?: AKasa[]; bankalar?: ABanka[] }
// Nakit kasa fişi (31 tahsilat, 32 ödeme), banka ve kart banka fişi (51 gelen havale, 61 kredi kartı tahsil)
export type ATahsilat = { id: string; tur: 'kasa' | 'banka'; tip: 31 | 32 | 51 | 61; tarih: string; saat: string; kasa_id?: string; bankahesap_id?: string; tutardov: number; cari_id: string; belgeno: string; aciklama: string; fis_id?: string | null }
// Türü (Alınan Sipariş), fiş numarasını ve para birimini aktarıcı doldurur
export type ASiparis = { id: string; belgeno: string; tarih: string; saat: string; opsiyongun: 0; opsiyontarih: string; teslimatgun: 0; teslimattarih: string; sube_id: string; cari_id: string; indirimkdvdahil: 0; aciklama: string
  kalemler: { id: string; tip: 1; kart_id: string; birim_id: string; miktar: number; fiyatdov: number; kdv: number; kdvdahil: 1 }[] }

export class AktariciYok extends Error {}

async function cagir<T>(yol: string, govde?: unknown): Promise<T> {
  let c: Response
  try {
    c = await fetch(ADRES + yol, govde === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) })
  } catch { throw new AktariciYok('Bu bilgisayarda Arniva aktarıcısı çalışmıyor.') }
  const j = await c.json().catch(() => null)
  if (!c.ok) throw new Error(j?.hata ?? `Aktarıcı hatası (${c.status})`)
  return j as T
}
export async function arnivaVeri() {
  const v = await cagir<AVeri>('/veri')
  if (!v.subeler) throw new Error('Aktarıcı eski sürüm. ArnivaAktarici-1.2.exe dosyasını çalıştırıp yeniden deneyin.')
  return v
}
export const siparisGonder = (firma: string, siparis: ASiparis) => cagir<{ fisno: string; tutar: number | null; vardi: boolean }>('/siparis', { firma, siparis })
export const tahsilatGonder = (firma: string, tahsilat: ATahsilat) => cagir<{ fisno: string; fis_id: string; tutar: number | null; vardi: boolean }>('/tahsilat', { firma, tahsilat })
export const cariAc = (firma: string, cari: { id: string; kodu: string; adi: string; unvan: string; vno: string; vdairesi: string }) => cagir<ACari>('/cari', { firma, cari })

export const yeniKimlik = () => `{${crypto.randomUUID().toUpperCase()}}`

const EK = new Set(['ltd', 'sti', 'as', 'san', 'tic', 've', 'a', 's', 'limited', 'sirketi', 'anonim', 'ticaret', 'turizm'])
export const sade = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const kelimeler = (s: string) => [...new Set(sade(s).split(' ').filter((k) => k && !EK.has(k)))]
/** Aranan kelimelerin ne kadarı adayda geçiyor (0–1); fazladan kelime puanı biraz düşürür */
export function benzerlik(aranan: string, aday: string) {
  const a = kelimeler(aranan), b = kelimeler(aday)
  if (!a.length || !b.length) return 0
  const n = a.filter((x) => b.some((y) => y === x || (x.length > 3 && y.startsWith(x)))).length
  return (2 * n) / (a.length + b.length) * (n === a.length ? 1 : 0.8)
}
export function adaylar<T extends { kodu: string; adi: string; unvan?: string }>(aranan: string, liste: T[], esik = 0.3, adet = 6) {
  const s = sade(aranan)
  return liste.map((x) => ({ x, p: x.kodu && sade(x.kodu) === s ? 2 : Math.max(benzerlik(aranan, x.adi), benzerlik(aranan, x.unvan ?? '')) + (s.length > 2 && sade(x.adi).includes(s) ? 0.3 : 0) }))
    .filter((y) => y.p >= esik).sort((a, b) => b.p - a.p).slice(0, adet).map((y) => y.x)
}
