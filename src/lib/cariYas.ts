import { gunu, type ESatir } from './ekstre'

// Cari Yaşlandırma: yalnız hesap yapar, cariye hiçbir şey yazmaz.
export type YUrun = { ad: string; normal: number }
export type Kalem = { ad: string; adet: number }
export type YSatir = {
  no: number; tarih: string; gun: number; islem: ESatir['islem']; fis: string | null; anahtar: string
  urunler: Kalem[]; satir: (Kalem & { birim: number })[]; tahmini: boolean; elle: boolean; bilinmiyor: boolean; duzeltilir: boolean; aciklama: string
  borc: number; alacak: number; guncel: number; bakiye: number
}
export type YSonuc = { baslangic: string | null; hicSifirlanmadi: boolean; satirlar: YSatir[]; kayitli: number; guncel: number; fark: number; tahmini: number; bilinmeyen: number }

export const SU = 'BOZDOĞAN MADRAN 19 LT. DAMACANA SU', TUP = '12 KG LPG ŞİŞMAN TÜP'
// MAVA'dan aktarılan satışlarda ürün yok. 2026 satış tutarlarından çıkarılan fiyat günleri: [başladığı gün, fiyat]
type Fiyatlar = [string, number][]
const SU_F: Fiyatlar = [['2026-01-01', 130], ['2026-02-04', 140], ['2026-03-23', 150], ['2026-07-09', 160], ['2026-08-01', 170], ['2026-10-01', 180]]
const TUP_F: Fiyatlar = [['2026-01-01', 1060], ['2026-01-17', 1120], ['2026-02-04', 1150], ['2026-03-23', 1250], ['2026-03-28', 1290], ['2026-04-03', 1375], ['2026-08-03', 1500], ['2026-09-03', 1550], ['2026-10-02', 1680], ['2026-11-02', 1850]]
const TUP_INDIRIMLI: Fiyatlar[] = [
  [['2026-01-05', 705], ['2026-01-17', 840], ['2026-02-05', 870], ['2026-03-11', 930], ['2026-03-30', 980], ['2026-04-07', 1055], ['2026-08-03', 1140], ['2026-09-03', 1200], ['2026-10-02', 1330], ['2026-11-02', 1530], ['2026-12-07', 1430]],
  [['2026-04-07', 1275], ['2026-08-03', 1400], ['2026-09-03', 1450], ['2026-10-02', 1580], ['2026-11-02', 1750]],
]
const kaydir = (g: string, n: number) => new Date(Date.parse(g) + n * 86400_000).toISOString().slice(0, 10)
// Fiyat değişimine 3 günden yakın satışta eski ve yeni fiyatın ikisi de denenir
const gecerli = (l: Fiyatlar, g: string) => l.filter(([bas], i) => kaydir(bas, -3) <= g && (!l[i + 1] || g < kaydir(l[i + 1][0], 3))).map((x) => x[1])

export function tahminEt(tarih: string, tutar: number): Kalem[] | null {
  const g = tarih.slice(0, 10), su = gecerli(SU_F, g), tup = gecerli(TUP_F, g), ind = TUP_INDIRIMLI.flatMap((l) => gecerli(l, g))
  const tam = (f: number[], enCok: number) => f.map((x) => tutar / x).filter((n) => Number.isInteger(n) && n > 0 && n <= enCok)
  const tek = (l: Kalem[][]) => { const m = new Map(l.map((x) => [JSON.stringify(x), x])); return m.size === 1 ? [...m.values()][0] : null }
  const sade = [...tam(su, 60).map((n) => [{ ad: SU, adet: n }]), ...tam(tup, 20).map((n) => [{ ad: TUP, adet: n }])]
  if (sade.length) return tek(sade)
  const diger: Kalem[][] = tam(ind, 20).map((n) => [{ ad: TUP, adet: n }])
  for (const t of tup) for (let a = 1; a <= 3; a++) for (const s of su) { const b = (tutar - a * t) / s; if (Number.isInteger(b) && b > 0 && b <= 5) diger.push([{ ad: TUP, adet: a }, { ad: SU, adet: b }]) }
  return tek(diger) // birden çok ihtimal varsa tahmin yok
}

const k2 = (n: number) => Math.round(n * 100) / 100
export const satirAnahtari = (s: ESatir) => `${s.tarih}|${s.fis ?? ''}|${Number(s.borc)}`

// l: musteri_ekstre_ayrinti satırları, en yeni üstte ve baştan sona
export function yaslandir(l: ESatir[], urunler: Map<string, YUrun>, elle: Record<string, Kalem[]>, bugun: string): YSonuc {
  const sifir = l.findIndex((s) => Number(s.bakiye) <= 0.005) // en son sıfırlandığı (ya da alacaklı olduğu) hareket
  const son = sifir < 0 ? l.length : sifir, satirlar: YSatir[] = []
  let bakiye = sifir < 0 ? 0 : k2(Number(l[sifir].bakiye))
  if (bakiye < -0.005) satirlar.push({ no: -1, tarih: l[sifir].tarih, gun: 0, islem: 'Devir', fis: null, anahtar: '', urunler: [], satir: [], tahmini: false, elle: false, bilinmiyor: false, duzeltilir: false, aciklama: 'Önceden kalan alacak', borc: 0, alacak: -bakiye, guncel: 0, bakiye })
  for (let i = son - 1; i >= 0; i--) {
    const s = l[i], borc = Number(s.borc), alacak = Number(s.alacak), anahtar = satirAnahtari(s)
    let satir: (Kalem & { birim: number })[] = [], kalem: Kalem[] = [], tahmini = false, elleMi = false
    const satis = s.islem === 'Sipariş' && borc > 0, urunVar = !!s.satirlar?.length
    if (urunVar) {
      // bedelsiz satır bedelsiz, iade eksi kalır; diğerleri bugünkü normal birim fiyatla
      satir = s.satirlar!.map((u) => { const f = Number(u.fiyat), n = urunler.get(u.ad)?.normal; return { ad: u.ad, adet: Number(u.adet), birim: f && n ? Math.sign(f) * n : f } })
      kalem = satir.map(({ ad, adet }) => ({ ad, adet }))
    } else if (satis) {
      const d = elle[anahtar]?.length ? elle[anahtar] : null
      elleMi = !!d; kalem = d ?? tahminEt(s.tarih, borc) ?? []; tahmini = !d && kalem.length > 0
      if (kalem.length && kalem.every((x) => urunler.get(x.ad))) satir = kalem.map((x) => ({ ...x, birim: urunler.get(x.ad)!.normal }))
    }
    // Ödenmiş olsun olmasın bütün alışlar güncel fiyatla; tahsilatlar alındığı tutarla düşülür
    const guncel = satir.length ? k2(satir.reduce((t, x) => t + x.adet * x.birim, 0)) : borc
    bakiye = k2(bakiye + guncel - alacak)
    satirlar.push({ no: s.no, tarih: s.tarih, gun: Math.max(0, Math.round((Date.parse(bugun) - Date.parse(gunu(s))) / 86400_000)), islem: s.islem, fis: s.fis, anahtar, urunler: kalem, satir, tahmini, elle: elleMi, bilinmiyor: satis && !satir.length, duzeltilir: satis && !urunVar, aciklama: s.islem === 'Sipariş' ? '' : s.aciklama ?? '', borc, alacak, guncel, bakiye })
  }
  const kayitli = l.length ? Number(l[0].bakiye) : 0
  return { baslangic: l.length && son > 0 ? gunu(l[son - 1]) : null, hicSifirlanmadi: sifir < 0, satirlar: son > 0 ? satirlar : [], kayitli, guncel: bakiye, fark: k2(bakiye - kayitli),
    tahmini: satirlar.filter((x) => x.tahmini).length, bilinmeyen: satirlar.filter((x) => x.bilinmiyor).length }
}
