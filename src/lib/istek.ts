import { sb } from './supabase'
import { saat, tl } from './format'

// Merkezde aynı kaydın iki kez yazılmasını önler. İnternet kayıt sırasında koparsa ya da düğmeye iki kez basılırsa,
// içeriği aynı olan deneme aynı numarayla gider; sunucu aynı numarayı ikinci kez yazmaz. Kayıt bitince numara bırakılır.
const acik = new Map<string, { imza: string; no: string }>()
const yeniNo = () => crypto.randomUUID?.() ?? `${Date.now().toString(16)}-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`
export function istekNo(yer: string, icerik: unknown) {
  const imza = JSON.stringify(icerik), v = acik.get(yer)
  if (v?.imza === imza) return v.no
  const no = yeniNo()
  acik.set(yer, { imza, no })
  return no
}
export const istekBitti = (yer: string) => { acik.delete(yer) }

// Kopan ilk denemenin kendi kaydı (no) sorulmaz. Aynı gün aynı müşteriden aynı tutar ve şekilde alınmış para varsa sorar (plasiyer de girmiş olabilir)
const AD: Record<string, string> = { nakit: 'nakit', kart: 'kart', havale: 'banka', cek: 'çek/senet', indirim: 'indirim' }
export async function benzerSor(musteri: number, gun: string, l: { tutar: number; yontem: string }[], no: string) {
  const { data } = await sb.from('tahsilat').select('tutar, yontem, zaman, istek, plasiyer:plasiyer_id(ad)').eq('musteri_id', musteri).neq('durum', 'silindi').gte('zaman', `${gun}T00:00:00+03:00`).lte('zaman', `${gun}T23:59:59.999+03:00`)
  const b = ((data ?? []) as unknown as { tutar: number; yontem: string; zaman: string; istek: string | null; plasiyer: { ad: string } | null }[]).find((x) => !x.istek?.startsWith(no) &&  l.some((y) => y.yontem === x.yontem && Math.abs(Number(x.tutar) - y.tutar) < 0.01))
  return !b || confirm(`DİKKAT: Bu müşteriden aynı gün ${tl(Number(b.tutar))} ${AD[b.yontem] ?? ''} zaten yazılmış (${saat(b.zaman)}, ${b.plasiyer?.ad ?? 'Merkez'}).\n\nBu ikinci bir ödeme mi? Evet ise Tamam'a basın.`)
}
