import { sb } from './supabase'

// Siparişleri canlı izler. Sayfadaki bütün ekranlar tek bağlantıyı paylaşır; değişen siparişin numarası bildirilir,
// ekran yalnız onu indirir. Bağlantı sağlamken dakikada bir, koptuysa 10 saniyede bir bütün liste yoklanır.
export type Olay = { id: number; plasiyer: number | null; silindi: boolean }
type Abone = { ilgili?: (o: Olay) => boolean; yenile: (olaylar: Olay[] | null) => void; gizliyken?: boolean; kuyruk: Map<number, Olay>; zaman?: ReturnType<typeof setTimeout>; son: number }
const aboneler = new Set<Abone>()
let kanal: ReturnType<typeof sb.channel> | null = null
let bagli = false
export const SAGLAM_MS = 60_000, KOPUK_MS = 10_000

const tam = (a: Abone) => { clearTimeout(a.zaman); a.kuyruk.clear(); a.son = Date.now(); a.yenile(null) }
const gorunur = () => document.visibilityState === 'visible'
function gelen(o: Olay) {
  for (const a of aboneler) {
    if (a.ilgili && !a.ilgili(o)) continue
    if (!a.gizliyken && !gorunur()) { a.son = 0; continue } // öne gelince bütün liste yenilenir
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
const yokla = () => { for (const a of aboneler) if ((a.gizliyken || gorunur()) && Date.now() - a.son >= (bagli ? SAGLAM_MS : KOPUK_MS) - 500) tam(a) }
const oneGeldi = () => { if (gorunur()) for (const a of aboneler) if (Date.now() - a.son > 3000) tam(a) }

// İlk yüklemeyi çağıran yapar. olaylar null ise bütün liste yenilenmeli.
export function siparisIzle(b: Pick<Abone, 'ilgili' | 'yenile' | 'gizliyken'>) {
  const a: Abone = { ...b, kuyruk: new Map(), son: Date.now() }
  aboneler.add(a)
  if (!kanal) { baglan(); saat = setInterval(yokla, KOPUK_MS); document.addEventListener('visibilitychange', oneGeldi); addEventListener('online', oneGeldi) }
  return () => {
    clearTimeout(a.zaman); aboneler.delete(a)
    setTimeout(() => { // ekran değişirken bağlantı kopup yeniden kurulmasın
      if (aboneler.size || !kanal) return
      void sb.removeChannel(kanal); kanal = null; bagli = false; clearInterval(saat); document.removeEventListener('visibilitychange', oneGeldi); removeEventListener('online', oneGeldi)
    }, 1000)
  }
}
// Değişen kayıtları eldeki listeye işler: listede olmayan eklenir, artık gelmeyen çıkar
export function birlestir<T extends { id: number }>(eski: T[], olaylar: Olay[], gelenler: T[], sirala: (a: T, b: T) => number) {
  const no = new Set(olaylar.map((o) => o.id))
  return [...eski.filter((x) => !no.has(x.id)), ...gelenler].sort(sirala)
}
