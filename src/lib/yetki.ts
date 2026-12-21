import type { Sayfa } from '../App'

export type Madde = { ad: string; sayfa: Sayfa; alt?: string; yonetici?: boolean }
type Grup = { ad: string; maddeler: Madde[] }

// Gruplar MAVA'daki menüyle aynı; her gün açılan Günlük Kasa doğrudan menüde, tanımlar Kuruluş'ta
export const GRUPLAR: Grup[] = [
  { ad: 'Kuruluş', maddeler: [
    { ad: 'Kullanıcılar', sayfa: 'tanim', alt: 'personel', yonetici: true },
    { ad: 'Semt Kullanıcı Tanımlama', sayfa: 'tanim', alt: 'semtpl' },
    { ad: 'Plasiyer ve Depolar', sayfa: 'tanim', alt: 'plasiyer' },
    { ad: 'Müşteri Grubu Tanımlama', sayfa: 'tanim', alt: 'mgrup' },
    { ad: 'Müşteri Grubu Fiyat Tanımlama', sayfa: 'tanim', alt: 'fiyat' },
    { ad: 'Masraf Kalemleri ve POS', sayfa: 'tanim', alt: 'diger' },
    { ad: 'Cep Telefonu Ayarı', sayfa: 'tanim', alt: 'cep' },
    { ad: 'MAVA Cari Aktarımı', sayfa: 'aktarim', yonetici: true },
  ] },
  { ad: 'Stok', maddeler: [
    { ad: 'Stok Grubu', sayfa: 'tanim', alt: 'grup' },
    { ad: 'Stoklar', sayfa: 'tanim', alt: 'stok' },
    { ad: 'Alış Faturaları', sayfa: 'alis' },
  ] },
  { ad: 'Depo', maddeler: [
    { ad: 'Depolar ve Ana Depo', sayfa: 'depolar' },
    { ad: 'Talepler', sayfa: 'talep' },
    { ad: 'Depo Fişleri', sayfa: 'fis' },
    { ad: 'Depo Açılış Fişi', sayfa: 'fis', alt: 'acilis' },
    { ad: 'Depo Sayımı', sayfa: 'depo' },
    { ad: 'Diğer Ürünlerin Stoğu', sayfa: 'depo', alt: 'diger' },
  ] },
  { ad: 'Sipariş', maddeler: [
    { ad: 'Sipariş Al', sayfa: 'siparis' },
    { ad: 'Müşteri Yönetimi', sayfa: 'musteri' },
    { ad: 'Sipariş Yönetimi', sayfa: 'yonetim' },
    { ad: 'Tahsilat Yönetimi', sayfa: 'tahsilat' },
    { ad: 'Müşteri Aramaları', sayfa: 'rapor', alt: 'arama' },
    { ad: 'Plasiyer Siparişleri', sayfa: 'plasiyer' },
  ] },
  { ad: 'Raporlar', maddeler: [
    { ad: 'Günlük Tüp Hesabı', sayfa: 'tup' },
    { ad: 'Tahsilat Raporları', sayfa: 'rapor', alt: 'tahsilat' },
    { ad: 'Yönetim Raporu', sayfa: 'rapor', alt: 'yonetim' },
    { ad: 'Stok Satış Raporu', sayfa: 'rapor', alt: 'satis' },
    { ad: 'Müşteri Bakiyesi', sayfa: 'borclu' },
    { ad: 'Personel Raporu', sayfa: 'rapor', alt: 'personel' },
  ] },
]
export const ILK_SEKME: Partial<Record<Sayfa, string>> = { tanim: 'stok', rapor: 'yonetim' }
// Menüde doğrudan duran sayfalar
export const TEK_SAYFALAR: Madde[] = [{ ad: 'Anasayfa', sayfa: 'pano' }, { ad: 'Mağaza Satış', sayfa: 'magaza' }, { ad: 'Günlük Kasa', sayfa: 'kasa' }]

export type Yetki = { rol: string; sayfalar?: string[] | null }
export const anahtar = (m: { sayfa: Sayfa; alt?: string }) => (m.alt ? `${m.sayfa}/${m.alt}` : m.sayfa)
/** Kullanıcı Tanımla penceresindeki liste: yalnız yöneticinin gördüğü sayfalar yok */
export const YETKI_SAYFALARI = [...TEK_SAYFALAR.map((m) => ({ modul: 'Ana menü', ad: m.ad, k: anahtar(m) })), ...GRUPLAR.flatMap((g) => g.maddeler.filter((m) => !m.yonetici).map((m) => ({ modul: g.ad, ad: m.ad, k: anahtar(m) })))]
const BILINEN = new Set(YETKI_SAYFALARI.map((x) => x.k))
/** Yönetici ve sınırı olmayan kullanıcı her sayfayı açar; diğeri yalnız işaretli olanları */
export function sayfaIzni(y: Yetki | null, sayfa: Sayfa, alt = '') {
  if (!y || y.rol !== 'personel' || !y.sayfalar) return true
  const s = sayfa === 'gunsonu' ? 'plasiyer' : sayfa, tam = `${s}/${alt || ILK_SEKME[s] || ''}` // adresteki gün gibi ekler sayfanın kendisi sayılır
  return y.sayfalar.includes(BILINEN.has(tam) ? tam : s)
}
