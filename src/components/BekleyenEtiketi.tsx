import type { Bekleyen } from '../lib/bekleyenSayi'
import { GECIKME_DK } from '../lib/bildirim'

// Seçili plasiyerin üzerindeki teslim edilmemiş sipariş sayısı; 45 dakikayı geçen varsa kırmızı. Üstüne gelince hangileri olduğu yazar
export default function BekleyenEtiketi({ b }: { b: Bekleyen | null }) {
  if (!b) return null
  return <span className={`k-bekleyen ${!b.adet ? 'yok' : b.dk >= GECIKME_DK ? 'gec' : ''}`} title={b.adet ? `Teslim edilmeyen siparişler (en eskisi ${b.dk} dk):\n${b.ozet}` : 'Bu plasiyerde teslim edilmeyen sipariş yok'}>{b.adet ? `${b.adet} bekleyen` : 'Bekleyen yok'}</span>
}
