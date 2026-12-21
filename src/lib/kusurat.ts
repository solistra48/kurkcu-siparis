import { paraTopla } from './hesapla'

// Metreyle satılan ürün; sunucudaki kusuratli_mi ile aynı kural. Diğer bütün ürünlerde adet tam sayıdır.
export const kusuratliMi = (ad: string | null | undefined) => (ad ?? '').toLocaleUpperCase('tr-TR').includes('HORTUM')
export const adetDuzelt = (n: number, ad: string | null | undefined) => (kusuratliMi(ad) ? Math.round(n * 100) / 100 : Math.round(n))
export const adetMetni = (n: number) => String(n).replace('.', ',')
/** Yazılırken: "2,5" de "2.5" de olur, virgülden sonra en çok iki hane. Tam sayılı üründe virgülden sonrası yok sayılır (2,5 yazılınca 25 olmasın). */
export const adetTemizle = (v: string, ad: string) => (kusuratliMi(ad) ? /^\d{0,4}(,\d{0,2})?/.exec(v.replace(/\./g, ',').replace(/[^\d,]/g, ''))![0] : v.split(/[.,]/)[0].replace(/\D/g, '').slice(0, 4))
export const adetOku = (v: string) => Number(v.replace(',', '.')) || 0
/** Sayım kutusu: "10+2,5" */
export const sayimOku = (v: string) => { const n = paraTopla(v.replace(/\./g, ',')); return n == null || Number.isNaN(n) || n < 0 ? null : n }
