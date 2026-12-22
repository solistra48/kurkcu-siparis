import { sb } from './supabase'

export type EmanetR = { id: string; satir: number; musteri_id: number; urun_id: number; fis: number; zaman: string; musteri: string; telefon: string; urun: string; adet: number; plasiyer: string; alindi: string | null } // alindi: geri alındığı gün
export type Birakilan = Omit<EmanetR, 'id' | 'alindi'>
export type Iade = { musteri_id: number; urun_id: number; adet: number; gun: string }

// Geri alınan boş hangi siparişinki yazılmaz; müşterinin aynı üründen en eski emaneti önce kapanır. Bir kısmı alınan satır ikiye bölünür
export function emanetEsle(birakilan: Birakilan[], iadeler: Iade[]): EmanetR[] {
  const havuz = new Map<string, { adet: number; gun: string }[]>()
  for (const i of [...iadeler].sort((a, b) => a.gun.localeCompare(b.gun))) { const k = `${i.musteri_id}-${i.urun_id}`; havuz.set(k, [...(havuz.get(k) ?? []), { adet: i.adet, gun: i.gun }]) }
  return [...birakilan].sort((a, b) => a.zaman.localeCompare(b.zaman) || a.satir - b.satir).flatMap((b) => {
    const h = havuz.get(`${b.musteri_id}-${b.urun_id}`) ?? [], l: EmanetR[] = []
    let kalan = b.adet
    while (kalan > 0 && h.length) {
      const n = Math.min(kalan, h[0].adet)
      l.push({ ...b, id: `${b.satir}-${l.length}`, adet: n, alindi: h[0].gun })
      kalan -= n; h[0].adet -= n
      if (h[0].adet <= 0) h.shift()
    }
    if (kalan > 0) l.push({ ...b, id: `${b.satir}-kalan`, adet: kalan, alindi: null })
    return l
  })
}

type Ham = { id: number; urun_id: number; emanet: number; urun: { ad: string } | null; siparis: { fis_no: number; teslim_zamani: string; musteri_id: number; musteri: { ad: string | null; soyad: string | null; unvan: string | null; telefonlar: { numara: string; ana: boolean | null }[] } | null; plasiyer: { ad: string } | null } }
export async function emanetListesi() {
  const birakilan: Birakilan[] = [], iadeler: Iade[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('siparis_satir').select('id, urun_id, emanet, urun:urun_id(ad), siparis:siparis_id!inner(fis_no, teslim_zamani, durum, musteri_id, musteri:musteri_id(ad, soyad, unvan, telefonlar:musteri_telefon(numara, ana)), plasiyer:plasiyer_id(ad))').gt('emanet', 0).eq('siparis.durum', 'teslim').order('id').range(i, i + 999)
    if (error) throw error
    for (const x of (data ?? []) as unknown as Ham[]) {
      const m = x.siparis.musteri, t = [...(m?.telefonlar ?? [])].sort((a, b) => Number(b.ana ?? false) - Number(a.ana ?? false))[0]
      birakilan.push({ satir: x.id, musteri_id: x.siparis.musteri_id, urun_id: x.urun_id, fis: x.siparis.fis_no, zaman: x.siparis.teslim_zamani, musteri: ([m?.ad, m?.soyad].filter(Boolean).join(' ') || m?.unvan || '').toLocaleUpperCase('tr-TR'), telefon: t?.numara ?? '', urun: x.urun?.ad ?? '', adet: Number(x.emanet), plasiyer: (x.siparis.plasiyer?.ad ?? '').toLocaleUpperCase('tr-TR') })
    }
    if ((data?.length ?? 0) < 1000) break
  }
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('stok_hareket').select('id, musteri_id, urun_id, asil_urun_id, miktar, gun').eq('tur', 'emanet_iade').order('id').range(i, i + 999)
    if (error) throw error
    for (const x of data ?? []) iadeler.push({ musteri_id: x.musteri_id, urun_id: x.asil_urun_id ?? x.urun_id, adet: Number(x.miktar), gun: x.gun })
    if ((data?.length ?? 0) < 1000) break
  }
  return emanetEsle(birakilan, iadeler)
}
