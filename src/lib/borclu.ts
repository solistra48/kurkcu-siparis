import { sb } from './supabase'
import { tarih } from './format'

export type Borclu = { musteri_id: number; ad: string; gsm: string | null; bakiye: number; semt: string | null; plasiyer_id: number | null; son_odeme: string | null; son_satis?: string | null }
// Sunucudaki sütunun adı eskiden kalma "bolge"; içinde semtin adı var
const duzenle = (d: unknown) => ((d ?? []) as (Omit<Borclu, 'semt'> & { bolge: string | null })[]).map(({ bolge, ...x }): Borclu => ({ ...x, semt: bolge }))
export type BakiyeTuru = 'borclu' | 'alacakli' | 'hepsi'

export async function bakiyeGetir(tur: BakiyeTuru) {
  const hepsi: Borclu[] = []
  for (let i = 0; ; i += 1000) { // sunucu bir seferde en çok 1000 satır verir
    const { data, error } = await sb.rpc('musteri_bakiye_listesi', { p_tur: tur }).range(i, i + 999)
    if (error) throw error
    hepsi.push(...duzenle(data))
    if ((data?.length ?? 0) < 1000) return hepsi
  }
}

export async function borcluGetir(plasiyer: number | null = null) {
  const { data, error } = await sb.rpc('borclu_listesi', { p_plasiyer: plasiyer })
  if (error) throw error
  return duzenle(data)
}

// Akşam hazırlanan liste ertesi günün tarihiyle adlanır: 11 Aralık akşamı → 1212
export function dosyaAdi(simdi = new Date()) {
  const y = new Date(simdi.getTime() + 86400_000)
  return `${String(y.getDate()).padStart(2, '0')}${String(y.getMonth() + 1).padStart(2, '0')}`
}

const gsmYaz = (n: string | null) => {
  return (n ?? '').replace(/\D/g, '')
}

function indir(blob: Blob, ad: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = ad
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export async function excelIndir(liste: Borclu[], ad = dosyaAdi(), sayfa = 'Borçlu Cari') {
  const XLSX = await import('xlsx-js-style')
  const toplam = liste.reduce((t, x) => t + Number(x.bakiye), 0)
  const kalin = { font: { bold: true } }
  const para = { numFmt: '#,##0.00' }
  const satirlar = [
    [],
    [{ v: 'MÜŞTERİ ADI', s: kalin }, { v: 'GSM', s: kalin }, { v: 'BAKİYE', s: { ...kalin, alignment: { horizontal: 'right' } } }],
    [{ v: 'TOPLAMLAR', s: kalin }, '', { v: toplam, t: 'n', s: { ...kalin, ...para } }],
    ...liste.map((x) => [x.ad, gsmYaz(x.gsm), { v: Number(x.bakiye), t: 'n', s: para }]),
  ]
  const ws = XLSX.utils.aoa_to_sheet(satirlar)
  ws['!cols'] = [{ wch: 42 }, { wch: 16 }, { wch: 14 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sayfa)
  const veri = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  indir(new Blob([veri], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${ad}.xlsx`)
}

async function fontBase64(yol: string) {
  const b = new Uint8Array(await (await fetch(`${import.meta.env.BASE_URL}fonts/${yol}`)).arrayBuffer())
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function pdfOlustur(liste: Borclu[], baslik = 'BORÇLU CARİ LİSTESİ') {
  const [{ jsPDF }, { default: autoTable }, normal, kalin] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), fontBase64('DejaVuSansCondensed.ttf'), fontBase64('DejaVuSansCondensed-Bold.ttf'),
  ])
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.addFileToVFS('dv.ttf', normal); doc.addFont('dv.ttf', 'DejaVu', 'normal')
  doc.addFileToVFS('dvb.ttf', kalin); doc.addFont('dvb.ttf', 'DejaVu', 'bold')
  doc.setFont('DejaVu', 'bold'); doc.setFontSize(12)
  doc.text(`${baslik} · ${new Date().toLocaleDateString('tr-TR')}`, 14, 14)
  const toplam = liste.reduce((t, x) => t + Number(x.bakiye), 0)
  const p = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  autoTable(doc, {
    startY: 19,
    head: [['MÜŞTERİ ADI', 'GSM', 'SON ÖDEME', { content: 'BAKİYE', styles: { halign: 'right' } }]],
    body: [[{ content: 'TOPLAMLAR', styles: { fontStyle: 'bold' } }, '', '', { content: p(toplam), styles: { fontStyle: 'bold' } }], ...liste.map((x) => [x.ad, gsmYaz(x.gsm), x.son_odeme ? tarih(x.son_odeme) : '', p(Number(x.bakiye))])],
    styles: { font: 'DejaVu', fontSize: 9, cellPadding: 1.2, lineWidth: 0.15, lineColor: [150, 163, 178] },
    headStyles: { font: 'DejaVu', fontStyle: 'bold', fillColor: [221, 228, 236], textColor: 0 },
    alternateRowStyles: { fillColor: [244, 246, 249] },
    columnStyles: { 1: { cellWidth: 32 }, 2: { cellWidth: 26 }, 3: { cellWidth: 30, halign: 'right' } },
    theme: 'plain',
  })
  return doc
}

export async function pdfIndir(liste: Borclu[], ad = dosyaAdi(), baslik?: string) {
  const doc = await pdfOlustur(liste, baslik)
  indir(doc.output('blob'), `${ad}.pdf`)
}

// Herhangi bir raporu basit Excel olarak indirir
export async function tabloExcel(dosya: string, baslik: string, kolonlar: string[], satirlar: (string | number | null)[][]) {
  const XLSX = await import('xlsx-js-style')
  const kalin = { font: { bold: true } }
  const ws = XLSX.utils.aoa_to_sheet([
    [{ v: baslik, s: { font: { bold: true, sz: 13 } } }], [],
    kolonlar.map((k) => ({ v: k, s: kalin })),
    ...satirlar.map((r) => r.map((v) => (typeof v === 'number' ? { v, t: 'n', s: { numFmt: Number.isInteger(v) ? '#,##0' : '#,##0.00' } } : v ?? ''))),
  ])
  ws['!cols'] = kolonlar.map((k, i) => ({ wch: i === 0 ? 30 : Math.max(12, k.length + 2) }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Rapor')
  indir(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${dosya}.xlsx`)
}

// Herhangi bir raporu yatay A4 PDF olarak indirir; sagda: sağa yaslanan sütunların sırası
export async function tabloPdf(dosya: string, baslik: string, kolonlar: string[], satirlar: string[][], alt: string[], sagda: number[]) {
  const [{ jsPDF }, { default: autoTable }, normal, kalin] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), fontBase64('DejaVuSansCondensed.ttf'), fontBase64('DejaVuSansCondensed-Bold.ttf'),
  ])
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  doc.addFileToVFS('dv.ttf', normal); doc.addFont('dv.ttf', 'DejaVu', 'normal')
  doc.addFileToVFS('dvb.ttf', kalin); doc.addFont('dvb.ttf', 'DejaVu', 'bold')
  doc.setFont('DejaVu', 'bold'); doc.setFontSize(12); doc.text(baslik, 8, 11)
  autoTable(doc, {
    startY: 15, margin: { left: 8, right: 8, top: 10, bottom: 10 }, head: [kolonlar], body: satirlar, foot: [alt], showFoot: 'lastPage', theme: 'plain',
    styles: { font: 'DejaVu', fontSize: 7.5, cellPadding: 1.1, lineWidth: 0.15, lineColor: [150, 163, 178] },
    headStyles: { fontStyle: 'bold', fillColor: [44, 62, 80], textColor: 255 }, footStyles: { fontStyle: 'bold', fillColor: [221, 228, 236], textColor: 0 },
    alternateRowStyles: { fillColor: [244, 246, 249] },
    didParseCell: (d) => { if (sagda.includes(d.column.index)) d.cell.styles.halign = 'right' },
  })
  indir(doc.output('blob'), `${dosya}.pdf`)
}

// Raporun tamamını sayfanın düğmeleri olmadan yazdırır; sagda verilmezse son üç sütun sağa yaslanır
export function tabloYazdir(baslik: string, kolonlar: string[], satirlar: string[][], alt: string[], sagda?: number[]) {
  const f = document.createElement('iframe')
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'
  document.body.append(f)
  const d = f.contentDocument!, ekle = (ust: Node, tur: string, metin?: string) => { const e = d.createElement(tur); if (metin != null) e.textContent = metin; ust.appendChild(e); return e }
  d.title = baslik
  ekle(d.head, 'style', `@page{size:A4 landscape;margin:8mm}body{font:11px Arial,sans-serif}h1{font-size:15px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #888;padding:3px 4px;text-align:left}thead{display:table-header-group}${sagda ? sagda.map((i) => `td:nth-child(${i + 1})`).join(',') : 'td:nth-last-child(-n+3)'}{text-align:right;white-space:nowrap}`)
  ekle(d.body, 'h1', baslik)
  const t = ekle(d.body, 'table'), satir = (ust: Node, h: string[], tur: string) => { const r = ekle(ust, 'tr'); h.forEach((x) => ekle(r, tur, x)) }
  satir(ekle(t, 'thead'), kolonlar, 'th')
  const g = ekle(t, 'tbody'); satirlar.forEach((x) => satir(g, x, 'td')); satir(g, alt, 'td'); (g.lastChild as HTMLElement).style.fontWeight = '700'
  f.contentWindow!.onafterprint = () => setTimeout(() => f.remove(), 500)
  f.contentWindow!.focus(); f.contentWindow!.print()
}
