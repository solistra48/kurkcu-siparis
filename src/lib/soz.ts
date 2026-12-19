import { sb, hataKaydet } from './supabase'

export type Soz = { musteri_id: number; ad: string; gsm: string | null; tarih: string; tutar: number; odenen: number; bakiye: number | null; notu: string | null; kacinci: number; durum: 'odedi' | 'gecikti' | 'bugun' | 'ileri' }
export const kalan = (s: Soz) => Math.max(0, Math.round((Number(s.tutar) - Number(s.odenen)) * 100) / 100)
export async function sozleriGetir(): Promise<Soz[]> {
  const { data, error } = await sb.rpc('odeme_sozleri')
  if (error) { hataKaydet(error); throw error }
  return (data ?? []) as Soz[]
}
