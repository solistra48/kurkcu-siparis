import { useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import Tel from '../components/Tel'
import { hataMetni, saat, tarih, telefonGoster } from '../lib/format'
import { tabloExcel } from '../lib/borclu'
import './klasik.css'

type Arama = { id: number; numara: string; kaynak: string | null; zaman: string }
type Kisi = { ad: string | null; soyad: string | null; unvan: string | null }
const SAYFA = 1000, PARCA = 200
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
// +90 532…, 532… → 0532… (müşteri telefonları böyle kayıtlı)
const duz = (n: string) => { const d = n.replace(/\D/g, ''); return d.length >= 10 ? `0${d.slice(-10)}` : d }
const HAT: Record<string, string> = { sabit: 'Sabit hat', cep: 'Cep' }
const KOLON = ['ADI', 'SOYADI', 'TEL', 'TARİH', 'HAT']

async function aramalariGetir(bas: string, bit: string) {
  const liste: Arama[] = []
  for (let i = 0; ; i += SAYFA) {
    const { data, error } = await sb.from('arama').select('id, numara, kaynak, zaman').gte('zaman', `${bas}T00:00:00+03:00`).lte('zaman', `${bit}T23:59:59.999+03:00`).order('id', { ascending: false }).range(i, i + SAYFA - 1)
    if (error) throw error
    liste.push(...((data ?? []) as Arama[]))
    if ((data?.length ?? 0) < SAYFA) break
  }
  const kisiler = new Map<string, Kisi[]>()
  const nolar = [...new Set(liste.map((x) => duz(x.numara)))]
  for (let i = 0; i < nolar.length; i += PARCA) {
    const { data, error } = await sb.from('musteri_telefon').select('numara, musteri:musteri_id(ad, soyad, unvan)').in('numara', nolar.slice(i, i + PARCA))
    if (error) throw error
    for (const t of (data ?? []) as unknown as { numara: string; musteri: Kisi | null }[]) if (t.musteri) kisiler.set(t.numara, [...(kisiler.get(t.numara) ?? []), t.musteri])
  }
  return liste.map((x) => {
    const k = kisiler.get(duz(x.numara)) ?? []
    const ad = k[0] ? k[0].ad || k[0].unvan || '' : 'Kayıtsız numara'
    return { id: x.id, kayitsiz: !k.length, hucre: [k.length > 1 ? `${ad} (+${k.length - 1} müşteri)` : ad, k[0]?.soyad ?? '', telefonGoster(duz(x.numara)), `${tarih(x.zaman)} ${saat(x.zaman)}`, HAT[x.kaynak ?? ''] ?? ''] }
  })
}

// MAVA'daki Müşteri Aramaları: telefon çalınca Sipariş Al'a düşen numaralar
export default function MusteriAramalari() {
  const [bas, setBas] = useState(bugun())
  const [bit, setBit] = useState(bugun())
  const [q, setQ] = useState('')
  const [suz, setSuz] = useState<string[]>(KOLON.map(() => ''))
  const [liste, setListe] = useState<Awaited<ReturnType<typeof aramalariGetir>> | null>(null)
  const [hata, setHata] = useState('')
  const [surum, setSurum] = useState(0)
  useEffect(() => {
    let iptal = false
    aramalariGetir(bas, bit).then((l) => { if (!iptal) { setListe(l); setHata('') } }, (e) => { if (!iptal) { hataKaydet(e); setHata(hataMetni(e)) } })
    return () => { iptal = true }
  }, [bas, bit, surum])
  useEffect(() => {
    const k = sb.channel('musteri-aramalari').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'arama' }, () => setSurum((x) => x + 1)).subscribe()
    return () => { sb.removeChannel(k) }
  }, [])
  const gorunen = useMemo(() => {
    // "0532 123" da "0532123" de bulunsun
    const sade = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/\s/g, '')
    return (liste ?? []).filter((x) => x.hucre.every((h, i) => sade(h).includes(sade(suz[i]))) && sade(x.hucre.join('')).includes(sade(q)))
  }, [liste, q, suz])
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bas} max={bit} onChange={(e) => e.target.value && setBas(e.target.value)} aria-label="Başlangıç Tarihi" />
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bit} min={bas} onChange={(e) => e.target.value && setBit(e.target.value)} aria-label="Bitiş Tarihi" />
        <button className="dugme" onClick={() => print()}>Yazdır</button>
        <button className="dugme ana" disabled={!gorunen.length} onClick={() => tabloExcel(`musteri-aramalari-${bas}-${bit}`, `Müşteri aramaları ${tarih(bas)} – ${tarih(bit)}`, KOLON, gorunen.map((x) => x.hucre)).catch((e) => { hataKaydet(e); setHata(hataMetni(e)) })}>Excel</button>
        <span className="soluk">{gorunen.length} arama</span>
        <input className="giris-kutu" style={{ maxWidth: 240, marginLeft: 'auto' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara" aria-label="Ara" />
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table className="k-tablo sol">
          <thead>
            <tr>{KOLON.map((k) => <th key={k}>{k}</th>)}</tr>
            <tr className="k-suz">{KOLON.map((k, i) => <th key={k}><input className="k-kutu" placeholder="Ara" aria-label={`${k} ara`} value={suz[i]} onChange={(e) => setSuz((s) => s.map((v, j) => (j === i ? e.target.value : v)))} /></th>)}</tr>
          </thead>
          <tbody>
            {gorunen.map((x) => <tr key={x.id}>{x.hucre.map((h, i) => <td key={i} style={i === 0 && x.kayitsiz ? { color: 'var(--kirmizi)' } : undefined}>{i === 2 ? <Tel no={h.replace(/\D/g, '')} /> : h}</td>)}</tr>)}
            {!gorunen.length && <tr><td colSpan={KOLON.length} style={{ padding: 18 }}>{liste ? (liste.length ? 'Aramaya uyan kayıt yok.' : 'Bu tarihlerde kayıtlı arama yok.') : hata ? 'Liste alınamadı.' : 'Yükleniyor…'}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
