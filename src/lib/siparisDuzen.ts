// Sipariş Yönetimi ile Sipariş Al'daki "Arayanın siparişi" kutusunun ortak kullandıkları
export type Ham = {
  id: number; fis_no: number; durum: string; odeme_durumu: string; belge_tipi: string; olusturuldu: string; teslim_zamani: string | null
  satis_grubu?: { ad: string } | null; notlar: string | null; plasiyer_id: number | null; depo_id: number | null; alan_kullanici: string | null; tip: string | null; musteri_id: number | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null; cari_verilir?: boolean } | null
  odeme_yontemi: string | null; avans: boolean; pos_id: number | null
  plasiyer: { ad: string } | null; depo: { ad: string } | null
  adres: { metin: string | null; tarif: string | null; apartman: string | null; dis_kapi: string | null; ic_kapi: string | null; semt: { ad: string } | null } | null
  satirlar: { id: number; adet: number; birim_fiyat: number; urun_id: number; degisim_fiyat?: number | null; urun: { kod: string | null; ad: string } | null }[]
  fiyat_degisim?: { satir_id: number; eski: number; yeni: number; kisi: string | null; zaman: string }[]
  arniva: { firma: string; durum: string; fisno: string | null }[]
}

export const DURUM: Record<string, string> = { yeni: 'Yeni Sipariş', teslim: 'Teslim Edildi', iptal: 'İptal Edildi' }
export const BELGE: Record<string, string> = { belgesiz: 'Belgesiz', yazarkasa: 'YazarKasa', irsaliye: 'İrsaliye', fatura: 'Fatura' }
export const SECIM = 'id, fis_no, durum, odeme_durumu, odeme_yontemi, avans, pos_id, belge_tipi, olusturuldu, teslim_zamani, notlar, plasiyer_id, depo_id, alan_kullanici, tip, musteri_id, musteri:musteri_id(ad, soyad, unvan, cari_verilir), plasiyer:plasiyer_id(ad), satis_grubu:satis_grubu_id(ad), depo:depo_id(ad), adres:adres_id(metin, tarif, apartman, dis_kapi, ic_kapi, semt(ad)), satirlar:siparis_satir(id, adet, birim_fiyat, urun_id, degisim_fiyat, urun:urun_id(kod, ad)), fiyat_degisim:siparis_fiyat_degisim(satir_id, eski, yeni, kisi, zaman), arniva:arniva_gonderim(firma, durum, fisno)'
export const tutar = (x: Ham) => x.satirlar.reduce((t, s) => t + Number(s.adet) * Number(s.birim_fiyat), 0)
// Teslimden sonra fiyatı değişen ürünler: teslimdeki fiyat, şimdiki fiyat ve son değiştiren. Eski fiyatına döndürülen sayılmaz
export const fiyatDegisen = (x: Ham) => (x.durum !== 'teslim' ? [] : x.satirlar.flatMap((s) => {
  const l = (x.fiyat_degisim ?? []).filter((d) => d.satir_id === s.id).sort((a, b) => a.zaman.localeCompare(b.zaman))
  return l.length && Number(l[0].eski) !== Number(s.birim_fiyat) ? [{ satir: s, eski: Number(l[0].eski), yeni: Number(s.birim_fiyat), son: l[l.length - 1] }] : []
}))
export type Plasiyer = { id: number; ad: string; depo?: { id: number }[] }
export const depoBul = (l: Plasiyer[], p: number | '' | null) => Math.min(...(l.find((y) => y.id === p)?.depo?.map((d) => d.id) ?? [Infinity])) // plasiyerin kendi deposu
