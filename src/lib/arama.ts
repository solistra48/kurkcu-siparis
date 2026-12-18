// Telefon çalınca açılan sekme, numarayı boş duran Sipariş Al sekmesine verip kapanır.
// Boş Sipariş Al yoksa (sipariş giriliyor, başka sayfa açık, program kapalı) arama kendi temiz sekmesinde kalır.
// Sekmeler aynı tarayıcıda BroadcastChannel ile konuşur.
type Mesaj =
  | { tur: 'bos-var-mi'; id: string }
  | { tur: 'bosum'; id: string; sekme: string; son: number }
  | { tur: 'ac'; id: string; sekme: string; no: string; kaynak: string }
  | { tur: 'aldim'; id: string }
const KANAL = 'kurkcu-arama'
const rastgele = () => Math.random().toString(36).slice(2) + Date.now().toString(36)
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const aramaSekmesiMi = () => sessionStorage.getItem('aramaSekmesi') === '1'

// true: arama açık programa verildi, bu sekmede program açılmasın
export async function aramayiDevret(): Promise<boolean> {
  const q = new URLSearchParams(location.search)
  const no = q.get('no')
  if (!no || typeof BroadcastChannel === 'undefined') return false
  const k = new BroadcastChannel(KANAL)
  const id = rastgele()
  const boslar: { sekme: string; son: number }[] = []
  let alindi = false
  k.onmessage = (e: MessageEvent<Mesaj>) => {
    if (e.data.id !== id) return
    if (e.data.tur === 'bosum') boslar.push(e.data)
    if (e.data.tur === 'aldim') alindi = true
  }
  k.postMessage({ tur: 'bos-var-mi', id } satisfies Mesaj)
  await bekle(250)
  // Birden çok boş sekme varsa en son kullanılan alır
  const hedef = boslar.sort((a, b) => b.son - a.son)[0]
  if (hedef) {
    k.postMessage({ tur: 'ac', id, sekme: hedef.sekme, no, kaynak: q.get('k') === 'cep' ? 'cep' : 'sabit' } satisfies Mesaj)
    for (let i = 0; i < 20 && !alindi; i++) await bekle(50)
  }
  k.close()
  return alindi
}

// Sipariş Al sekmesi: boşsa gelen aramayı alır
export function aramaDinle(bosMu: () => boolean, al: (no: string, kaynak: string) => void) {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const k = new BroadcastChannel(KANAL)
  const sekme = rastgele()
  let son = Date.now()
  const kullanildi = () => { son = Date.now() }
  addEventListener('pointerdown', kullanildi); addEventListener('keydown', kullanildi)
  k.onmessage = (e: MessageEvent<Mesaj>) => {
    const m = e.data
    if (m.tur === 'bos-var-mi' && bosMu()) k.postMessage({ tur: 'bosum', id: m.id, sekme, son } satisfies Mesaj)
    if (m.tur === 'ac' && m.sekme === sekme && bosMu()) { k.postMessage({ tur: 'aldim', id: m.id } satisfies Mesaj); al(m.no, m.kaynak) }
  }
  return () => { k.close(); removeEventListener('pointerdown', kullanildi); removeEventListener('keydown', kullanildi) }
}
