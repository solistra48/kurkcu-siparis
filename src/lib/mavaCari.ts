import { sb } from './supabase'

// MAVA "Toplu Ekstre" Excel dosyasını tarayıcıda okur. Dosya açılınca 100 MB'ı geçtiği için parça parça çözülür, belleğe tümü alınmaz.
export type CariSatir = [kod: string, sira: number, tarih: string, tahsilat: 0 | 1, fis: string, aciklama: string, tutar: number, kisi?: string, depo?: string, urunler?: unknown]
export type CariDosya = { satirlar: CariSatir[]; bakiye: Record<string, number>; musteri: number; ilk: string; son: string; borclu: number; borc: number; alacakli: number; alacak: number; musteriler?: unknown[]; yeni?: number }

const VARLIK: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const coz = (s: string) => (s.includes('&') ? s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (t, k: string) => (k[0] === '#' ? String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : VARLIK[k] ?? t)) : s)
const metin = (s: string) => { let t = ''; for (const m of s.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) t += m[1]; return coz(t) }
export const mavaBakiye = (s: string) => {
  const m = s.trim().match(/^-?([\d.]+(?:,\d+)?)\s*\(([AB])\)/)
  return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) * (m[2] === 'A' ? -1 : 1) : null
}

type Giris = { ad: string; bas: number; boy: number; yontem: number }
async function zipOku(f: File): Promise<Giris[]> {
  const kuyruk = new DataView(await f.slice(Math.max(0, f.size - 65_557)).arrayBuffer())
  let i = kuyruk.byteLength - 22
  while (i >= 0 && kuyruk.getUint32(i, true) !== 0x06054b50) i--
  if (i < 0) throw new Error('Bu dosya Excel (.xlsx) dosyası değil.')
  const boy = kuyruk.getUint32(i + 12, true), bas = kuyruk.getUint32(i + 16, true)
  const d = new DataView(await f.slice(bas, bas + boy).arrayBuffer()), l: Giris[] = []
  for (let p = 0; p + 46 <= d.byteLength && d.getUint32(p, true) === 0x02014b50;) {
    const n = d.getUint16(p + 28, true)
    l.push({ ad: new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, n)), bas: d.getUint32(p + 42, true), boy: d.getUint32(p + 20, true), yontem: d.getUint16(p + 10, true) })
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true)
  }
  return l
}
async function akis(f: File, g: Giris) {
  const b = new DataView(await f.slice(g.bas, g.bas + 30).arrayBuffer())
  const bas = g.bas + 30 + b.getUint16(26, true) + b.getUint16(28, true)
  const s = f.slice(bas, bas + g.boy).stream()
  return (g.yontem === 0 ? s : s.pipeThrough(new DecompressionStream('deflate-raw'))).pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader()
}
const sutunNo = (r: string) => { let n = 0; for (const c of r) { const k = c.charCodeAt(0); if (k < 65 || k > 90) break; n = n * 26 + k - 64 } return n - 1 }

// Sayfanın satırlarını sırayla verir; "dur" dönerse okumayı bırakır
async function satirla(f: File, g: Giris, ortak: string[], isle: (h: string[]) => 'dur' | void) {
  const o = await akis(f, g)
  let kalan = ''
  for (;;) {
    const { done, value } = await o.read()
    kalan += value ?? ''
    const son = kalan.lastIndexOf('</row>')
    if (son >= 0) {
      const parca = kalan.slice(0, son + 6)
      kalan = kalan.slice(son + 6)
      for (const r of parca.matchAll(/<row[^>]*?>([\s\S]*?)<\/row>/g)) {
        const h: string[] = []
        let i = 0
        for (const c of r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const yer = c[1].match(/\br="([A-Z]+)/)
          if (yer) i = sutunNo(yer[1])
          const ic = c[2] ?? '', v = ic.match(/<v>([\s\S]*?)<\/v>/)?.[1]
          h[i++] = c[1].includes('t="s"') ? ortak[Number(v)] ?? '' : c[1].includes('inlineStr') ? metin(ic) : coz(v ?? '')
        }
        if (isle(h) === 'dur') { await o.cancel().catch(() => {}); return }
      }
    }
    if (done) return
  }
}

// Stok satış raporları, müşteri bakiyeleri ve müşteri listesinden hazırlanan tek dosya (.gz)
async function paketOku(f: File): Promise<CariDosya> {
  const p = JSON.parse(await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text()) as { tur: string; hareket: CariSatir[]; bakiye: Record<string, number>; yeni: unknown[]; degisen: unknown[] }
  if (p.tur !== 'kurkcu-ekstre') throw new Error('Bu dosya ekstre dosyası değil.')
  const t: Record<string, number> = {}
  for (const s of p.hareket) t[s[0]] = (t[s[0]] ?? 0) + (s[3] ? -1 : 1) * Math.round(s[6] * 100)
  for (const [k, b] of Object.entries(p.bakiye)) if (Math.abs((t[k] ?? 0) - Math.round(b * 100)) > 0) throw new Error(`${k} kodlu müşterinin bakiyesi tutmuyor.`)
  const d = Object.values(p.bakiye), arti = d.filter((x) => x > 0), eksi = d.filter((x) => x < 0), gun = p.hareket.map((s) => s[2]).sort()
  return { satirlar: p.hareket, bakiye: p.bakiye, musteri: d.length, ilk: gun[0], son: gun[gun.length - 1], borclu: arti.length, borc: arti.reduce((x, y) => x + y, 0), alacakli: eksi.length, alacak: -eksi.reduce((x, y) => x + y, 0), musteriler: [...p.yeni, ...p.degisen], yeni: p.yeni.length }
}

export async function cariOku(f: File, ilerleme: (satir: number) => void): Promise<CariDosya> {
  if (f.name.endsWith('.gz')) return paketOku(f)
  const giris = await zipOku(f)
  const ortak: string[] = []
  const og = giris.find((g) => g.ad === 'xl/sharedStrings.xml')
  if (og) { const o = await akis(f, og); let t = ''; for (;;) { const { done, value } = await o.read(); t += value ?? ''; if (done) break } for (const m of t.matchAll(/<si>([\s\S]*?)<\/si>/g)) ortak.push(metin(m[1])) }
  const satirlar: CariSatir[] = [], sonBakiye: Record<string, number> = {}, sira: Record<string, number> = {}, toplam: Record<string, number> = {}
  let ilk = '9999', son = '', bulundu = false
  for (const g of giris.filter((x) => /^xl\/worksheets\/[^/]+\.xml$/.test(x.ad))) {
    let k: Record<string, number> | null = null
    await satirla(f, g, ortak, (h) => {
      if (!k) {
        k = Object.fromEntries(h.map((x, i) => [(x ?? '').trim(), i]))
        if (['CARIKODU', 'TARİH', 'İŞLEM', 'BORÇ', 'ALACAK', 'BAKİYE'].some((x) => k![x] == null)) return 'dur'
        bulundu = true
        return
      }
      const kod = (h[k['CARIKODU']] ?? '').trim()
      if (!kod) return
      const no = `${kod} kodlu müşterinin ${(sira[kod] ?? 0) + 1}. hareketi`
      const tarih = (h[k['TARİH']] ?? '').trim().slice(0, 19), islem = (h[k['İŞLEM']] ?? '').trim()
      if (!/^\d{4}-\d{2}-\d{2}/.test(tarih)) throw new Error(`${no}: tarih okunamadı (${tarih || 'boş'}).`)
      if (islem !== 'Sipariş' && islem !== 'Tahsilat') throw new Error(`${no}: bilinmeyen işlem "${islem}".`)
      const borc = Number(h[k['BORÇ']] || 0), alacak = Number(h[k['ALACAK']] || 0), b = mavaBakiye(h[k['BAKİYE']] ?? '')
      if (!Number.isFinite(borc) || !Number.isFinite(alacak) || b == null) throw new Error(`${no}: tutar okunamadı.`)
      if (islem === 'Sipariş' ? alacak : borc) throw new Error(`${no}: borç ve alacak yerleri beklenenden farklı.`)
      sira[kod] = (sira[kod] ?? 0) + 1
      toplam[kod] = Math.round(((toplam[kod] ?? 0) + borc - alacak) * 100) / 100
      if (Math.abs(toplam[kod] - b) > 0.009) throw new Error(`${no}: bakiye tutmuyor (hesap ${toplam[kod]}, MAVA ${b}).`)
      sonBakiye[kod] = b
      satirlar.push([kod, sira[kod], tarih, islem === 'Tahsilat' ? 1 : 0, (h[k['FİŞ NO']] ?? '').trim(), (h[k['AÇIKLAMA']] ?? '').trim(), islem === 'Tahsilat' ? alacak : borc])
      if (tarih < ilk) ilk = tarih
      if (tarih > son) son = tarih
      if (satirlar.length % 5000 === 0) ilerleme(satirlar.length)
    })
    if (bulundu) break
  }
  if (!bulundu) throw new Error('Dosyada CARIKODU, TARİH, İŞLEM, BORÇ, ALACAK, BAKİYE sütunları olan sayfa yok. MAVA "Toplu Ekstre" dosyasını seçin.')
  if (!satirlar.length) throw new Error('Dosyada hareket yok.')
  const d = Object.values(sonBakiye), arti = d.filter((x) => x > 0), eksi = d.filter((x) => x < 0)
  return { satirlar, bakiye: sonBakiye, musteri: d.length, ilk, son, borclu: arti.length, borc: arti.reduce((t, x) => t + x, 0), alacakli: eksi.length, alacak: -eksi.reduce((t, x) => t + x, 0) }
}

const PARCA = 3000
export type CariSonuc = { satir: number; musteri: number; borclu: number; borc: number; alacakli: number; alacak: number }
export async function cariYukle(ad: string, d: CariDosya, ilerleme: (n: number) => void): Promise<CariSonuc> {
  // Yeni müşteriler hareketlerden önce açılır; aynı dosya yeniden yüklenirse işlenmiş olanlar atlanır
  for (let i = 0; i < (d.musteriler?.length ?? 0); i += 40) {
    const { error } = await sb.rpc('mava_musteri_isle', { p: d.musteriler!.slice(i, i + 40) })
    if (error) throw error
  }
  const { data: id, error } = await sb.rpc('mava_yukle_basla', { p_dosya: ad })
  if (error) throw error
  for (let i = 0; i < d.satirlar.length; i += PARCA) {
    for (let deneme = 1; ; deneme++) {
      const { data: yok, error } = await sb.rpc('mava_yukle_parca', { p_yukleme: id, p_satirlar: d.satirlar.slice(i, i + PARCA) })
      if (!error) {
        if ((yok as string[])?.length) throw new Error(`Programda olmayan müşteri kodları var: ${(yok as string[]).slice(0, 10).join(', ')}. Önce bu müşteriler eklenmeli.`)
        break
      }
      if (deneme >= 4) throw error
      await new Promise((r) => setTimeout(r, deneme * 1500)) // bağlantı kopmuş olabilir; aynı parça iki kez yazılmaz
    }
    ilerleme(Math.min(i + PARCA, d.satirlar.length))
  }
  const { data, error: e2 } = await sb.rpc('mava_yukle_bitir', { p_yukleme: id, p_satir: d.satirlar.length, p_bakiye: d.bakiye })
  if (e2) throw e2
  for (let i = 0; i < 60; i++) { const { data: n, error } = await sb.rpc('mava_yukle_temizle'); if (error || !n) break } // önceki yüklemenin satırları
  return data as CariSonuc
}
