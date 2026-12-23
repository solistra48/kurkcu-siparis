import { sb, hataKaydet } from './supabase'

// Günün avansları: kart tahsilatının içinde ayrıca gösterilir (kart toplamına zaten dahildir)
export type Avans = { plasiyer_id: number | null; pos_id: number | null; tutar: number }
export async function gunAvansi(gun: string, plasiyer?: number): Promise<Avans[]> {
  let q = sb.from('tahsilat').select('plasiyer_id, pos_id, tutar').eq('avans', true).neq('durum', 'silindi').gte('zaman', `${gun}T00:00:00+03:00`).lte('zaman', `${gun}T23:59:59.999+03:00`)
  if (plasiyer) q = q.eq('plasiyer_id', plasiyer)
  const { data, error } = await q
  if (error) { hataKaydet(error); return [] }
  return (data ?? []).map((x) => ({ ...x, tutar: Number(x.tutar) }))
}
export const avansTopla = (l: Avans[]) => Math.round(l.reduce((t, x) => t + x.tutar, 0) * 100) / 100
// Formdaki "avans" seçeneği kayıtta işaretli kredi kartıdır
export const yontemCoz = (y: string) => (y === 'avans' ? { yontem: 'kart', avans: true } : { yontem: y, avans: false })
// Sipariş Al'da ödeme "Avans" seçilen siparişte plasiyere çıkan not
export const AVANS_NOTU = 'Bu müşteri FATURA ister! Lütfen kartı AVANS olarak çekin. Nakitse CARİ FİŞİ yazın.'
export const bankali = (y: string) => ['kart', 'avans', 'havale'].includes(y)
