// Aynı ekranda hizalı duran fiyatlar: hep iki kuruş haneli
export const tl2 = (n: number | string | null | undefined) => `${Number(n ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`
export const tl = (n: number | string | null | undefined) =>
  `${Number(n ?? 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ₺`

export const saat = (t: string | null | undefined) =>
  t ? new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : ''

export const tarih = (t: string | null | undefined) =>
  t ? new Date(t).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''

// İleri tarihli siparişte bekleme, seçilen saatten başlar
export const beklemeBasi = (s: { olusturuldu: string; ileri_tarih?: string | null }) => (s.ileri_tarih && s.ileri_tarih > s.olusturuldu ? s.ileri_tarih : s.olusturuldu)
// 135 → "2 sa 15 dk", bir günü geçince "2 gün"
export const sureYaz = (dk: number) => (dk < 60 ? `${dk} dk` : dk < 1440 ? `${Math.floor(dk / 60)} sa${dk % 60 ? ` ${dk % 60} dk` : ''}` : `${Math.floor(dk / 1440)} gün`)
export const bugunMu = (t: string) => new Date(t).toDateString() === new Date().toDateString()
export const dakikaGecti = (t: string) => Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000))

export const telefonGoster = (n: string | null | undefined) => {
  if (!n) return ''
  const d = n.replace(/\D/g, '')
  return d.length === 11 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9)}` : n
}

// Kişi adları her ekranda BÜYÜK harfle yazılır
export const buyuk = (v: string | null | undefined) => (v ?? '').toLocaleUpperCase('tr-TR')
export const adSoyad = (m: { ad?: string | null; soyad?: string | null; unvan?: string | null }) =>
  buyuk([m.ad, m.soyad].filter(Boolean).join(' ') || m.unvan || 'İsimsiz müşteri')

export const bekleRengi = (dk: number) => (dk < 20 ? 'var(--yesil)' : dk < 40 ? 'var(--turuncu)' : 'var(--kirmizi)')

export const hataMetni = (e: unknown) => {
  const m = (e as { message?: string })?.message ?? String(e)
  if (/Invalid login credentials/i.test(m)) return 'Kullanıcı adı ya da şifre yanlış.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'İnternet bağlantısı yok ya da sunucuya ulaşılamıyor.'
  return m
}

// "1.750" → 1750, "1750,50" → 1750.5, "1750.5" → 1750.5
export const sayiOku = (v: string) => {
  const t = v.trim().replace(/\s|₺/g, '')
  if (!t) return null
  const d = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, '')
  const n = Number(d)
  return Number.isFinite(n) ? n : null
}

// Yalnız rakam, boşluk ve telefon işaretleri yazıldıysa telefon, yoksa isim aranır
export const telefonMu = (v: string) => /^[\d\s()+\-./]+$/.test(v.trim())
// Telefon tamamlanınca her zaman 0 ile başlayan 11 hane, bitişik: "532 123 45 67", "+90 532…", "0090…" → 05321234567. Yarım numara ve isim olduğu gibi kalır.
export const telefonYaz = (v: string) => {
  // Rehberden ve WhatsApp'tan kopyalanan numaralarda görünmeyen işaretler ve özel boşluk/tire gelebiliyor
  const c = v.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2010-\u2015]/g, '-')
  if (!telefonMu(c)) return c
  const d = c.replace(/\D/g, '').replace(/^00/, ''), ulke = /^\D*(\+|00)/.test(c)
  if (ulke ? d.length >= 12 : /^90\d{10}$/.test(d)) return `0${d.slice(-10)}`
  if (/^[2-58]\d{9}$/.test(d)) return `0${d}`
  return /^0\d{10}$/.test(d) ? d : c
}
// Kayıtlar büyük harfli: "ismail" ve "altın" Türkçe büyütülmeden bulunmuyor
export const aramaMetni = (q: string) => { const t = telefonYaz(q); return telefonMu(t) ? t.replace(/\D/g, '') : t.trim().toLocaleUpperCase('tr-TR') }
