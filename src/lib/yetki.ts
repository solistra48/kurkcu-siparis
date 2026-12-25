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
    { ad: 'Depo Yönetim', sayfa: 'depo' },
    { ad: 'Diğer Ürünlerin Stoğu', sayfa: 'depo', alt: 'diger' },
  ] },
  { ad: 'Sipariş', maddeler: [
    { ad: 'Sipariş Al', sayfa: 'siparis' },
    { ad: 'Müşteri Yönetimi', sayfa: 'musteri' },
    { ad: 'Sipariş Yönetimi', sayfa: 'yonetim' },
    { ad: 'Tahsilat Yönetimi', sayfa: 'tahsilat' },
    { ad: 'Plasiyer Siparişleri', sayfa: 'plasiyer' },
    { ad: 'Müşteri Aramaları', sayfa: 'rapor', alt: 'arama' },
  ] },
  { ad: 'Raporlar', maddeler: [
    { ad: 'Günlük Tüp Hesabı', sayfa: 'tup' },
    { ad: 'Tahsilat Raporları', sayfa: 'rapor', alt: 'tahsilat' },
    { ad: 'Yönetim Raporu', sayfa: 'rapor', alt: 'yonetim' },
    { ad: 'Stok Satış Raporu', sayfa: 'rapor', alt: 'satis' },
    { ad: 'Müşteri Stok Detaylı Rapor', sayfa: 'mustok' },
    { ad: 'Müşteri Ekstresi', sayfa: 'ekstre' },
    { ad: 'Cari Yaşlandırma', sayfa: 'cariyas' },
    { ad: 'Müşteri Bakiyesi', sayfa: 'borclu' },
    { ad: 'Personel Raporu', sayfa: 'rapor', alt: 'personel' },
    { ad: 'Emanet Listesi', sayfa: 'emanet' },
  ] },
]
export const ILK_SEKME: Partial<Record<Sayfa, string>> = { tanim: 'stok', rapor: 'yonetim', arniva: 'siparis' }
