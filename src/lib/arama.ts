// Telefon çalınca açılan sekme, numarayı açık duran program sekmesine verip kapanır; orada bir sipariş kutusu açılır.
// Program açık değilse bu sekme programın kendisi olur.
// Sekmeler aynı tarayıcıda BroadcastChannel ile konuşur.
type Mesaj =
  | { tur: 'kim-var'; id: string }
  | { tur: 'ben'; id: string; sekme: string; son: number }
  | { tur: 'ac'; id: string; sekme: string; no: string; kaynak: string }
  | { tur: 'aldim'; id: string }
const KANAL = 'kurkcu-arama'
const rastgele = () => Math.random().toString(36).slice(2) + Date.now().toString(36)
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms))

// true: arama açık programa verildi, bu sekmede program açılmasın
export async function aramayiDevret(): Promise<boolean> {
  const q = new URLSearchParams(location.search)
  const no = q.get('no')
  if (!no || typeof BroadcastChannel === 'undefined') return false
  const k = new BroadcastChannel(KANAL)
  const id = rastgele()
  const acikler: { sekme: string; son: number }[] = []
  let alindi = false
  k.onmessage = (e: MessageEvent<Mesaj>) => {
    if (e.data.id !== id) return
    if (e.data.tur === 'ben') acikler.push(e.data)
    if (e.data.tur === 'aldim') alindi = true
  }
  k.postMessage({ tur: 'kim-var', id } satisfies Mesaj)
  await bekle(250)
  // Birden çok program sekmesi açıksa en son kullanılan alır
  const hedef = acikler.sort((a, b) => b.son - a.son)[0]
  if (hedef) {
    k.postMessage({ tur: 'ac', id, sekme: hedef.sekme, no, kaynak: q.get('k') === 'cep' ? 'cep' : 'sabit' } satisfies Mesaj)
    for (let i = 0; i < 20 && !alindi; i++) await bekle(50)
  }
  k.close()
  return alindi
}

// Açık duran program sekmesi gelen aramayı alır
export function aramaDinle(al: (no: string, kaynak: string) => void) {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const k = new BroadcastChannel(KANAL)
  const sekme = rastgele()
  let son = Date.now()
  const kullanildi = () => { son = Date.now() }
  addEventListener('pointerdown', kullanildi); addEventListener('keydown', kullanildi)
  k.onmessage = (e: MessageEvent<Mesaj>) => {
    const m = e.data
    if (m.tur === 'kim-var') k.postMessage({ tur: 'ben', id: m.id, sekme, son } satisfies Mesaj)
    if (m.tur === 'ac' && m.sekme === sekme) { k.postMessage({ tur: 'aldim', id: m.id } satisfies Mesaj); al(m.no, m.kaynak) }
  }
  return () => { k.close(); removeEventListener('pointerdown', kullanildi); removeEventListener('keydown', kullanildi) }
}
