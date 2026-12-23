import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni } from '../lib/format'
import { hesapla } from '../lib/hesapla'
import { kusuratliMi, sayimOku } from '../lib/kusurat'

type Urun = { id: number; ad: string; sira: number; kritik_stok: number | null; grup: { ad: string; sira: number } | null }
type Stok = { depo_id: number; urun_id: number; adet: number }
const oku = (u: Urun, v: string | undefined) => (kusuratliMi(u.ad) ? sayimOku(v ?? '') : hesapla(v ?? ''))
const buyuk = (v: string) => v.toLocaleUpperCase('tr-TR')

// Tüp ve damacana dışındaki bütün ürünler: satış, alış ve depo fişiyle kendiliğinden değişir, sayılan adet yazılınca düzelir
export default function DigerStok({ depo, depolar, sec }: { depo: number | ''; depolar: { id: number; ad: string }[]; sec: (id: number | '') => void }) {
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [stok, setStok] = useState<Stok[] | null>(null)
  const [giris, setGiris] = useState<Record<number, string>>({})
  const [ara, setAra] = useState('')
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => {
    const { data, error } = await sb.rpc('diger_stok')
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]); setStok([]) } else setStok((data ?? []) as Stok[])
  }, [])
  useEffect(() => {
    sb.from('urun').select('id, ad, sira, kritik_stok, grup:urun_grubu(ad, sira)').eq('bos_doner', false).eq('aktif', true).then(({ data }) =>
      setUrunler(((data ?? []) as unknown as Urun[]).sort((a, b) => (a.grup?.sira ?? 99) - (b.grup?.sira ?? 99) || (a.grup?.ad ?? '').localeCompare(b.grup?.ad ?? '', 'tr') || a.sira - b.sira || a.ad.localeCompare(b.ad, 'tr'))))
    void yukle()
  }, [yukle])
  useEffect(() => { setGiris({}); setMesaj(null) }, [depo])
  const adet = (u: number, d?: number) => (stok ?? []).filter((x) => x.urun_id === u && (d == null || x.depo_id === d)).reduce((t, x) => t + x.adet, 0)
  const gorunen = useMemo(() => { const k = buyuk(ara).split(/\s+/).filter(Boolean); return urunler.filter((u) => k.every((x) => buyuk(`${u.ad} ${u.grup?.ad ?? ''}`).includes(x))) }, [ara, urunler])
  const dolu = urunler.filter((u) => giris[u.id]?.trim())
  const hatali = dolu.some((u) => oku(u, giris[u.id]) == null)
  const depoAd = depolar.find((d) => d.id === depo)?.ad
  const kaydet = async () => {
    setBekle(true); setMesaj(null)
    const { data, error } = await sb.rpc('diger_stok_say', { p: { depo_id: depo, satirlar: dolu.map((u) => ({ urun_id: u.id, sayilan: oku(u, giris[u.id]) })) } })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]); return }
    setGiris({}); setMesaj(['yesil', Number(data) ? `Kaydedildi. ${data} ürünün stoğu güncellendi.` : 'Sayılanlar stokla aynı, değişen yok.']); void yukle()
  }
  const yaz = (n: number) => <b style={{ color: n < 0 ? 'var(--kirmizi)' : undefined }}>{n.toLocaleString('tr-TR')}</b>
  const sag = { textAlign: 'right' as const }
  let grup = ''
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <b style={{ fontSize: 17 }}>Diğer ürünlerin stoğu{depoAd ? ` · ${depoAd}` : ''}</b>
        <input className="giris-kutu" style={{ width: 220, marginLeft: 'auto' }} placeholder="Ürün ara" aria-label="Ürün ara" value={ara} onChange={(e) => setAra(e.target.value)} />
        <select className="giris-kutu" style={{ width: 'auto' }} aria-label="Stok deposu" value={depo} onChange={(e) => sec(Number(e.target.value) || '')}><option value="">Sayım İçin Depo Seçin</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select>
      </div>
      <span className="soluk kucuk">Satışta teslim edilince düşer, alış faturasıyla artar, depo fişiyle yer değiştirir. İlk kez başlarken depoda olanı sayıp yazın. Boş bıraktığınız ürün değişmez.</span>
      {mesaj && <div className={`uyari ${mesaj[0]}`}>{mesaj[1]}</div>}
      {!stok ? <p>Yükleniyor…</p> : (
        <div style={{ overflowX: 'auto' }}>
          <table className="liste">
            <thead><tr><th>Ürün</th><th style={sag}>Bütün depolar</th>{depo && <><th style={sag}>{depoAd}</th><th style={{ ...sag, width: 130 }}>Sayılan</th><th style={{ width: 70 }}>Fark</th></>}</tr></thead>
            <tbody>{gorunen.flatMap((u) => {
              const t = adet(u.id), v = depo ? adet(u.id, depo) : 0, s = oku(u, giris[u.id]), yazili = !!giris[u.id]?.trim(), g = u.grup?.ad ?? 'DİĞER'
              const bas = g !== grup; grup = g
              return [...(bas ? [<tr key={`g${g}`}><td colSpan={5} style={{ background: 'var(--zemin2)', fontWeight: 700, fontSize: 13 }}>{g}</td></tr>] : []),
                <tr key={u.id}>
                  <td>{u.ad}{u.kritik_stok != null && t < u.kritik_stok && <span className="etiket kirmizi" style={{ marginLeft: 8 }}>Kritik</span>}</td><td style={sag}>{yaz(t)}</td>
                  {depo && <><td style={sag}>{yaz(v)}</td>
                    <td style={sag}><input className="giris-kutu" style={{ width: 110, padding: '4px 8px', textAlign: 'right', borderColor: yazili && s == null ? 'var(--kirmizi)' : undefined }} aria-label={`${u.ad} sayılan`} value={giris[u.id] ?? ''} onChange={(e) => setGiris((x) => ({ ...x, [u.id]: e.target.value }))} /></td>
                    <td>{yazili && s != null && s !== v && <b style={{ color: s < v ? 'var(--kirmizi)' : 'var(--yesil)' }}>{s > v ? '+' : ''}{(s - v).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}</b>}</td></>}
                </tr>]
            })}</tbody>
          </table>
        </div>
      )}
      {depo && <button className="dugme ana buyuk" disabled={!dolu.length || hatali || bekle} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : `Sayımı Kaydet${dolu.length ? ` (${dolu.length} ürün)` : ''}`}</button>}
    </div>
  )
}
