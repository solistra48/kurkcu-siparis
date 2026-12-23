// Google Haritalar'a adresin tamamı değil "cadde/sokak + bina no" gönderilir; apartman, kat, daire yazınca Google bulamıyor.
type Yer = { enlem: number | null; boylam: number | null; adres: string | null; mahalle?: string | null; semt?: string | null; konum_arama?: string | null; konum_kaynak?: string | null; konum_tarihi?: string | null; konum_eden?: string | null }

const MAHALLE: [RegExp, string][] = [
  [/HAT[İI]P[İI]R[İI]M[İI]|H\s*\.\s*[İI]R[İI]M[İI]/, 'HATİPİRİMİ'], [/K\s*\.\s*ALTI|KEMERALTI/, 'KEMERALTI'], [/A\s*\.\s*ALAN|ARMUTALAN|(?<!\p{L})ARM(?!\p{L})/u, 'ARMUTALAN'], [/C\s*\.\s*AVLU|CAM[İI]\s*AVLU/, 'CAMİAVLU'],
  [/ÇILDIR/, 'ÇILDIR'], [/TEPE/, 'TEPE'], [/SARIANA/, 'SARIANA'], [/S[İI]TELER/, 'SİTELER'], [/BELD[İI]B[İI]/, 'BELDİBİ'], [/[İI]ÇMELER/, 'İÇMELER'], [/ÇAMD[İI]B[İI]/, 'ÇAMDİBİ'], [/AKSAZ/, 'AKSAZ'], [/AKTAŞ/, 'AKTAŞ'],
]
const TUR: [RegExp, string][] = [[/^CA?D/, 'CADDESİ'], [/^B/, 'BULVARI'], [/^YOLU/, 'YOLU'], [/^S/, 'SOKAK']]
const KISALTMA: [RegExp, string][] = ([
  ['M\\.KEMAL ?PAŞA|MUSTAFA KEMALPAŞA', 'MUSTAFA KEMAL PAŞA'], ['U\\.EGEMENL[İI]K', 'ULUSAL EGEMENLİK'], ['H\\.IŞIK', 'HASAN IŞIK'], ['H\\.YÜZAK', 'HAMDİ YÜZAK'], ['Y\\.NAD[İI]', 'YUNUS NADİ'], ['Y\\.YOL', 'YENİYOL'],
  ['(?:ORG\\.)?M\\.MUĞLALI', 'MUSTAFA MUĞLALI'], ['K\\.SEYFETT[İI]N', 'KEMAL SEYFETTİN'], ['M\\.ELG[İI]N', 'MÜNİR ELGİN'], ['G\\.AL[İI] YÜCEL', 'GAZİ ALİ YÜCEL'],
] as const).map(([k, v]) => [new RegExp(`(?<!\\p{L})(?:${k})(?!\\p{L})`, 'u'), v])
const mahalleBul = (v: string) => MAHALLE.find(([r]) => r.test(v))?.[1] ?? ''

// "KEMERALTI MAH. 123.SOKAK SELÇUK APT. NO:7/2 KAT:1" → "123. SOKAK NO:7 KEMERALTI"; cadde ya da sokak adı yoksa boş döner
export function sokakVeNo(adres: string, semt?: string | null) {
  const m = adres.toLocaleUpperCase('tr-TR').replace(/^\s*(?:EV|İŞ|MÜŞ)(?: ADRES[İI])?\s*:\s*/, '').replace(/(?<=\p{L}{2})(?=SOKAK)/u, ' ').replace(/\s+/g, ' ').trim()
  const mah = /^(.*?)MAH(?:ALLES[İI])?(?!\p{L})[\s.,]*/u.exec(m) ?? /^(.*?)(?<!\p{L})MH(?!\p{L})[\s.,]*/u.exec(m)
  let ic = mah ? m.slice(mah[0].length) : m
  let mahalle = mahalleBul(mah ? mah[1] : '')
  if (!mah) for (const [r, ad] of MAHALLE) { const b = r.exec(ic); if (b?.index === 0) { mahalle = ad; ic = ic.slice(b[0].length).trim(); break } }
  const sayili = /(?<![\d\p{L}/:])(\d+(?:\/\d+)?)\s*\.?\s*(?:SOKAK|SOKAĞI|SOK|SK)(?!\p{L})\.?/u.exec(ic) // numaralı sokak varsa bina oradadır
  const adli = /^[\s.,]*((?:75\s*\.?\s*)?\p{L}[^\d:,]*?)\s*\.?\s*(?<!\p{L})(CADDES[İI]|CADDE|CAD|CD|BULVARI|BULV|BLV|SOKAK|SOKAĞI|SOK|SK|YOLU)(?!\p{L}|\s*CAD)\.?/u.exec(ic)
  const b = sayili ?? adli
  if (!b) return ''
  const kalan = ic.slice(b.index + b[0].length)
  const no = (/(?<!\p{L})NO?\s*[:.]\s*(\d+)/u.exec(kalan) ?? /(?<!\p{L})NO\s*(\d+)/u.exec(kalan) ?? (/(?<!\p{L})NO?\s*[:.]/u.test(kalan) ? null : /^[\s.,]*(\d+)(?![\d.]*\s*KAT)/u.exec(kalan) ?? /(?<![\d:.\p{L}/])(\d+)\/\d+/u.exec(kalan)))?.[1]
  const ad = sayili ? `${sayili[1]}. SOKAK` : `${KISALTMA.reduce((t, [r, y]) => t.replace(r, y), adli![1].replace(/\s*\.\s*/g, '.')).replace(/\.(?=\p{L})/gu, '. ').trim()} ${TUR.find(([r]) => r.test(adli![2]))![1]}`
  // Aynı numaralı sokak birkaç mahallede var; adı olan caddede mahalle aramayı bozmasın diye yazılmaz
  return [ad, no && `NO:${no}`, sayili && (mahalle || (mah ? '' : mahalleBul((semt ?? '').toLocaleUpperCase('tr-TR'))))].filter(Boolean).join(' ')
}

// Sokak adı hiç yazılmamış adreste ("ARMUTALAN MAH. SOKAK NO:48 ÖĞRETMENLER SİTESİ") site, apartman ya da otel adı aranır
export function binaAdi(adres: string) {
  const m = adres.toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ')
  const temiz = m.replace(/(?<!\p{L})(?:NO?|DA[İI]RE|DA|D|KAT|K)\s*[:.]\s*\S*/gu, ' ').replace(/^.*?MAH(?:ALLES[İI])?(?!\p{L})[\s.,]*/u, '').replace(/(?<!\p{L})(?:SOKAK|SOK|CAD)(?!\p{L})\.?/gu, ' ').replace(/\s+/g, ' ').trim()
  const b = /^(.*?(?<!\p{L})(?:S[İI]TES[İI]|APT|APART|APARTMANI|OTEL|OTEL[İI]|KONUTLARI|EVLER[İI]|LOJMANLARI|REZ[İI]DANS|RES[İI]DENCE))(?!\p{L})/u.exec(temiz)?.[1]
  return b && b.split(' ').length > 1 ? [b, mahalleBul(m)].filter((x, i) => x && (!i || !b.includes(x))).join(' ') : ''
}

const konumlu = (s: Yer) => !!s.enlem && !!s.boylam
// Merkezin haritada bakıp teyit ettiği arama varsa o, yoksa adres yazısından çıkarılan
const aranacak = (s: Yer) => s.konum_arama?.trim() || [sokakVeNo(s.adres ?? '', s.semt) || binaAdi(s.adres ?? '') || [s.adres, s.mahalle, s.semt].filter(Boolean).join(' '), 'Marmaris'].join(' ')
export const konumYazisi = (s: Yer) => konumlu(s) ? `${s.enlem},${s.boylam}` : aranacak(s)
const haritaAra = (s: Yer) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(konumYazisi(s))}`

// Kayıtlı konum varsa doğrudan oraya gider; yoksa cadde + bina no aranır, adreste cadde yazmıyorsa site/apartman adı, o da yoksa adresin tamamı
export const yolTarifi = (s: Yer) => konumlu(s) || s.konum_arama ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(konumYazisi(s))}` : haritaAra(s)
export const haritaSayfasi = haritaAra
// Sayfanın içine gömülen harita (anahtarsız); müşteri adı değil yalnız sokak ve bina no gider
export const haritaGom = (s: Yer, uydu = false) => `https://www.google.com/maps?q=${encodeURIComponent(konumYazisi(s))}&hl=tr&z=17${uydu ? '&t=k' : ''}&output=embed`
// Bulunan yerin ne kadar güvenilir olduğu ekranda yazar; aranacak hiçbir şey yoksa boş
export const konumTuru = (s: Yer) => konumlu(s) || s.konum_arama ? 'teyitli' as const : /NO:/.test(sokakVeNo(s.adres ?? '', s.semt)) ? 'sokak' as const : !sokakVeNo(s.adres ?? '', s.semt) && binaAdi(s.adres ?? '') ? 'bina' as const : s.adres?.trim() || s.mahalle || s.semt ? 'yaklasik' as const : null

// Haritada aranan yere yapıştırılan koordinat ya da Google Haritalar bağlantısı; düz yazıysa null
export function koordinatBul(v: string): { enlem: number; boylam: number } | null {
  let m = v.trim(); try { m = decodeURIComponent(m) } catch { /* yarım % işareti: olduğu gibi bakılır */ }
  const b = [...m.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)].at(-1) ?? /[?&](?:q|query|destination|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(m) ?? /^\(?(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\)?$/.exec(m)
  return b ? { enlem: Number(b[1]), boylam: Number(b[2]) } : null
}
export const baglantiMi = (v: string) => /^\s*(https?:\/\/|maps\.app|goo\.gl)/i.test(v)
// Konumu en son kim, ne zaman teyit etti: "Hacı Dalkılıç · 23.12.2026 14:05"; teyitsiz adreste boş
export function teyitEden(s: Yer) {
  if (!konumlu(s) && !s.konum_arama) return ''
  const kim = s.konum_eden || (s.konum_kaynak === 'plasiyer' ? 'Plasiyer' : '')
  const ne = s.konum_tarihi ? new Date(s.konum_tarihi).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  return [kim, ne].filter(Boolean).join(' · ')
}
