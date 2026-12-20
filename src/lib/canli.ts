import { sb } from './supabase'

// Siparişleri canlı izler. Sayfadaki bütün ekranlar tek bağlantıyı paylaşır; değişen siparişin numarası bildirilir,
// ekran yalnız onu indirir. Bağlantı sağlamken dakikada bir, koptuysa 10 saniyede bir sipariş imzaları yoklanır;
// imzası değişen sipariş varsa yalnız o indirilir. Bütün liste ilk açılışta, öne gelince ve 10 dakikada bir alınır.
export type Olay = { id: number; plasiyer: number | null; silindi: boolean }
type Abone = { ilgili?: (o: Olay) => boolean; yenile: (olaylar: Olay[] | null) => void; gizliyken?: boolean; kuyruk: Map<number, Olay>; zaman?: ReturnType<typeof setTimeout>; son: number; hazir?: boolean } // hazir: listesi eldeki imzalardan sonra alındı
const aboneler = new Set<Abone>()
let kanal: ReturnType<typeof sb.channel> | null = null
let bagli = false
export const SAGLAM_MS = 60_000, KOPUK_MS = 10_000, TAM_MS = 600_000
type Imza = Record<string, [number | null, number]> // sipariş no → [plasiyer, imza]
let imzalar: Imza | null = null, sonYoklama = 0, yoklaniyor = false

const tam = (a: Abone) => { clearTimeout(a.zaman); a.kuyruk.clear(); a.son = Date.now(); a.hazir = !!imzalar; a.yenile(null) }
const gorunur = () => document.visibilityState === 'visible'
function gelen(o: Olay) {
  for (const a of aboneler) {
    if (a.ilgili && !a.ilgili(o)) continue
    if (!a.gizliyken && !gorunur()) { a.son = 0; a.hazir = false; continue } // öne gelince bütün liste yenilenir
    a.kuyruk.set(o.id, o)
    clearTimeout(a.zaman)
    a.zaman = setTimeout(() => { // aynı anda gelen birkaç değişiklik tek istekte alınır
      const l = [...a.kuyruk.values()]
      a.kuyruk.clear()
      if (l.length > 20) tam(a); else a.yenile(l)
    }, 400)
  }
}
function baglan() {
  kanal = sb.channel('siparis-canli')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'siparis' }, (p) => {
      const y = (p.eventType === 'DELETE' ? p.old : p.new) as { id: number; plasiyer_id?: number | null }
      gelen({ id: y.id, plasiyer: y.plasiyer_id ?? null, silindi: p.eventType === 'DELETE' })
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'siparis_uyari' }, (p) => gelen({ id: (p.new as { siparis_id: number }).siparis_id, plasiyer: null, silindi: false }))
    .subscribe((d) => {
      const once = bagli
      bagli = d === 'SUBSCRIBED'
      // Kopukken kaçan değişiklikler: yeniden bağlanınca bütün liste bir kez alınır
      if (bagli && !once) for (const a of aboneler) if (Date.now() - a.son > 300 && (a.gizliyken || gorunur())) tam(a)
    })
}
let saat: ReturnType<typeof setInterval> | undefined
const yokla = async () => {
  const bakan = () => [...aboneler].filter((a) => a.gizliyken || gorunur())
  if (yoklaniyor || !bakan().length || Date.now() - sonYoklama < (bagli ? SAGLAM_MS : KOPUK_MS) - 500) return
  yoklaniyor = true; sonYoklama = Date.now()
  const { data, error } = await sb.rpc('siparis_imzalari')
  yoklaniyor = false
  if (error || !data) { imzalar = null; for (const a of bakan()) tam(a); return } // imza alınamazsa eskisi gibi bütün liste
  const eski = imzalar, yeni = data as Imza, olaylar: Olay[] = []
  imzalar = yeni
  if (eski) {
    for (const id in yeni) if (eski[id]?.[1] !== yeni[id][1]) olaylar.push({ id: Number(id), plasiyer: yeni[id][0], silindi: false })
    for (const id in eski) if (!(id in yeni)) olaylar.push({ id: Number(id), plasiyer: eski[id][0], silindi: false })
  }
  for (const a of bakan()) {
    if (!eski || !a.hazir || Date.now() - a.son >= TAM_MS) { tam(a); continue }
    const l = olaylar.filter((o) => !a.ilgili || a.ilgili(o))
    if (l.length > 20) tam(a); else if (l.length) a.yenile(l)
  }
}
const oneGeldi = () => { if (gorunur()) for (const a of aboneler) if (Date.now() - a.son > 3000) tam(a) }

// İlk yüklemeyi çağıran yapar. olaylar null ise bütün liste yenilenmeli.
export function siparisIzle(b: Pick<Abone, 'ilgili' | 'yenile' | 'gizliyken'>) {
  const a: Abone = { ...b, kuyruk: new Map(), son: Date.now() }
  aboneler.add(a)
  if (!kanal) { baglan(); saat = setInterval(() => void yokla(), KOPUK_MS); document.addEventListener('visibilitychange', oneGeldi); addEventListener('online', oneGeldi) }
  return () => {
    clearTimeout(a.zaman); aboneler.delete(a)
    setTimeout(() => { // ekran değişirken bağlantı kopup yeniden kurulmasın
      if (aboneler.size || !kanal) return
      void sb.removeChannel(kanal); kanal = null; bagli = false; imzalar = null; clearInterval(saat); document.removeEventListener('visibilitychange', oneGeldi); removeEventListener('online', oneGeldi)
    }, 1000)
  }
}
// Değişen kayıtları eldeki listeye işler: listede olmayan eklenir, artık gelmeyen çıkar
export function birlestir<T extends { id: number }>(eski: T[], olaylar: Olay[], gelenler: T[], sirala: (a: T, b: T) => number) {
  const no = new Set(olaylar.map((o) => o.id))
  return [...eski.filter((x) => !no.has(x.id)), ...gelenler].sort(sirala)
}
