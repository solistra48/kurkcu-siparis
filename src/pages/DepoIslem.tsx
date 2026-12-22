import { useCallback, useEffect, useRef, useState } from 'react'
import FisStokAra from '../components/FisStokAra'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, tarih } from '../lib/format'
import { hesapla } from '../lib/hesapla'

type Depo = { id: number; ad: string; tur: string }
type Urun = { id: number; kod: string | null; ad: string; takip: boolean; grup: string }
type Emanet = { musteri_id: number; ad: string | null; soyad: string | null; urun_id: number; urun: string; emanette: number }
type Hesap = { kim: string; boy: string; fark: number; son_gun: string }
export type Islem = 'transfer' | 'takas' | 'emanet'
export const ISLEMLER: [Islem, string][] = [['transfer', 'TRANSFER'], ['takas', 'TAKAS'], ['emanet', 'EMANET GELEN']]
const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)
const KUTULAR = [['vd', 'Verilen dolu'], ['vb', 'Verilen boş'], ['ad', 'Alınan dolu'], ['ab', 'Alınan boş']] as const

// Takas (başka bayiyle tüp değişimi) ve müşteriden emanet tüpün geri gelişi; düzeni depo fişiyle aynıdır
export default function DepoIslem({ islem, setIslem, depolar, urunler }: { islem: 'takas' | 'emanet'; setIslem: (x: Islem) => void; depolar: Depo[]; urunler: Urun[] }) {
  const takas = islem === 'takas'
  const [gun, setGun] = useState(gunIst())
  const [depo, setDepo] = useState<number | ''>('')
  const [kim, setKim] = useState('')
  const [ek, setEk] = useState<number[]>([])
  const [adet, setAdet] = useState<Record<string, string>>({})
  const [emanetler, setEmanetler] = useState<Emanet[] | null>(null)
  const [hesaplar, setHesaplar] = useState<Hesap[]>([])
  const [ara, setAra] = useState('')
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [bekle, setBekle] = useState(false)
  const arama = useRef<HTMLInputElement>(null), odak = useRef<string | null>(null), kutular = useRef<Record<string, HTMLInputElement | null>>({})
  const yukle = useCallback(async () => {
    const [e, t] = await Promise.all([sb.from('musteri_emanet').select('musteri_id, ad, soyad, urun_id, urun, emanette').gt('emanette', 0).order('ad'), sb.from('takas_hesabi').select('kim, boy, fark, son_gun').order('kim')])
    const h = e.error ?? t.error
    if (h) { hataKaydet(h); setMesaj(['hata', hataMetni(h)]); return }
    setEmanetler((e.data ?? []) as Emanet[]); setHesaplar((t.data ?? []) as Hesap[])
  }, [])
  useEffect(() => { void yukle() }, [yukle])
  useEffect(() => setDepo((x) => x || (depolar.find((d) => d.tur === 'ana')?.id ?? '')), [depolar])
  useEffect(() => { if (odak.current) { const k = kutular.current[odak.current]; odak.current = null; k?.focus(); k?.scrollIntoView({ block: 'nearest' }) } })

  const tupler = urunler.filter((u) => u.takip), satirlar = tupler.filter((u) => ek.includes(u.id))
  const yaz = (k: string, v: string) => { setMesaj(null); setAdet((x) => ({ ...x, [k]: v })) }
  const sayi = (k: string) => (adet[k]?.trim() ? hesapla(adet[k]) : 0)
  const hatali = Object.keys(adet).some((k) => { const n = sayi(k); return n == null || n < 0 })
  const topla = (ks: string[]) => satirlar.reduce((t, u) => t + ks.reduce((a, k) => a + (sayi(`${u.id}-${k}`) ?? 0), 0), 0)
  const verilen = topla(['vd', 'vb']), alinan = topla(['ad', 'ab'])
  const eAnah = (x: Emanet) => `e${x.musteri_id}-${x.urun_id}`
  const gelenler = (emanetler ?? []).filter((x) => (sayi(eAnah(x)) ?? 0) > 0), gelen = gelenler.reduce((t, x) => t + sayi(eAnah(x))!, 0)
  const farkYaz = (n: number) => (n === 0 ? 'Denk' : `${Math.abs(n)} tüp ${n > 0 ? 'fazla verdik' : 'fazla aldık'}`)
  const temizle = () => { setAdet({}); setEk([]); setKim('') }

  const kaydet = async () => {
    if (!depo) { setMesaj(['hata', 'Depo seçin.']); return }
    const ad = depolar.find((d) => d.id === depo)?.ad
    const gonder = (p: Record<string, unknown>) => sb.rpc('depo_hareket_ekle', { p: { gun, depo_id: depo, ...p } })
    if (takas) {
      if (!kim.trim()) { setMesaj(['hata', 'Takası kiminle yaptığınızı yazın.']); return }
      const l = satirlar.flatMap((u) => ([['vd', 'dolu', -1], ['vb', 'bos', -1], ['ad', 'dolu', 1], ['ab', 'bos', 1]] as const).map(([k, durum, yon]) => ({ urun_id: u.id, durum, miktar: yon * sayi(`${u.id}-${k}`)! })).filter((x) => x.miktar))
      setBekle(true)
      const { error } = await gonder({ tur: 'takas', aciklama: kim.trim().replace(/\s+/g, ' '), satirlar: l })
      setBekle(false)
      if (error) { hataKaydet(error); setMesaj(['hata', hataMetni(error)]); return }
      setMesaj(['tamam', `✓ ${ad} · ${kim.trim()} takası kaydedildi: ${verilen} verildi, ${alinan} alındı · ${farkYaz(verilen - alinan)}`])
    } else {
      const fazla = gelenler.find((x) => sayi(eAnah(x))! > x.emanette)
      if (fazla) { setMesaj(['hata', `${adSoyad(fazla)} müşterisinde ${fazla.emanette} emanet var, daha fazlası yazılamaz.`]); return }
      setBekle(true)
      for (const m of new Set(gelenler.map((x) => x.musteri_id))) {
        const l = gelenler.filter((x) => x.musteri_id === m)
        const { error } = await gonder({ tur: 'emanet_iade', musteri_id: m, aciklama: '', satirlar: l.map((x) => ({ urun_id: x.urun_id, durum: 'bos', miktar: sayi(eAnah(x)) })) })
        if (error) { setBekle(false); hataKaydet(error); setMesaj(['hata', `${adSoyad(l[0])}: ${hataMetni(error)}`]); void yukle(); return }
        setAdet((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith(`e${m}-`)))) // kaydedilen ikinci kez gönderilmesin
      }
      setBekle(false); setMesaj(['tamam', `✓ ${gelen} emanet tüp ${ad} deposuna boş olarak girdi.`])
    }
    temizle(); void yukle()
  }
  const kutu = (k: string, ad: string, sonraki?: string) => (
    <input ref={(e) => { kutular.current[k] = e }} className={`k-kutu${sayi(k) == null ? ' asan' : ''}`} inputMode="numeric" placeholder="0" aria-label={ad} value={adet[k] ?? ''} onFocus={(e) => e.target.select()} onChange={(e) => yaz(k, e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (sonraki ? kutular.current[sonraki] : arama.current)?.focus() } }} />
  )
  const q = ara.toLocaleLowerCase('tr-TR').trim(), gorunen = (emanetler ?? []).filter((x) => !q || `${adSoyad(x)} ${x.urun}`.toLocaleLowerCase('tr-TR').includes(q))
  const acikHesap = hesaplar.filter((x) => x.fark)
  return (
    <div className="k-fis-govde k-acilis">
      <div className="k-fis-ust">
        <label>Tarih</label><input type="date" className="k-kutu" value={gun} min={gunIst(6)} max={gunIst()} onChange={(e) => e.target.value && setGun(e.target.value)} aria-label="Tarih" />
        <label>İşlem</label><select className="k-kutu" value={islem} onChange={(e) => setIslem(e.target.value as Islem)} aria-label="İşlem">{ISLEMLER.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label>Depo</label>
        <select className="k-kutu" value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')} aria-label="Depo">
          <option value="">Seçin</option>
          {([['ana', 'Ana depo'], ['arac', 'Araçlar'], ['plasiyer', 'Plasiyer depoları']] as const).map(([t, b]) => <optgroup key={t} label={b}>{depolar.filter((d) => d.tur === t).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</optgroup>)}
        </select>
        {takas ? <><label>Kiminle</label><input className="k-kutu" list="takas-kim" value={kim} onChange={(e) => { setMesaj(null); setKim(e.target.value.toLocaleUpperCase('tr-TR')) }} placeholder="Bayi adı" aria-label="Kiminle" /><datalist id="takas-kim">{[...new Set(hesaplar.map((x) => x.kim))].map((x) => <option key={x} value={x} />)}</datalist></>
          : <><label>Ara</label><input className="k-kutu" value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Müşteri adı" aria-label="Müşteri ara" /></>}
      </div>
      {takas && <FisStokAra kutu={arama} urunler={tupler} ekli={ek} sec={(u) => { setMesaj(null); setEk((x) => (x.includes(u.id) ? x : [...x, u.id])); odak.current = `${u.id}-vb` }} />}
      {mesaj && <div className={`k-mesaj ${mesaj[0]}`} role="status">{mesaj[1]}</div>}
      <div className="k-liste">
        {takas ? <table className="k-tablo k-fis-tablo">
          <thead><tr><th>Stok Kodu</th><th className="sol">Stok Adı</th>{KUTULAR.map(([k, v]) => <th key={k}>{v}</th>)}<th>Fark</th><th>İşlem</th></tr></thead>
          <tbody>
            {!satirlar.length && <tr><td colSpan={8} style={{ padding: 18 }}>Stok Ara'dan tüpü seçin, verdiğiniz ve aldığınız adedi yazın.</td></tr>}
            {satirlar.map((u) => { const f = KUTULAR.reduce((t, [k]) => t + (k[0] === 'v' ? 1 : -1) * (sayi(`${u.id}-${k}`) ?? 0), 0); return <tr key={u.id}>
              <td>{u.kod}</td><td className="sol">{u.ad}</td>{KUTULAR.map(([k, v]) => <td key={k}>{kutu(`${u.id}-${k}`, `${u.ad} ${v}`, k === 'vb' ? `${u.id}-ab` : k === 'vd' ? `${u.id}-vb` : k === 'ad' ? `${u.id}-ab` : undefined)}</td>)}
              <td>{f ? farkYaz(f) : ''}</td><td><button className="k-btn kirmizi" onClick={() => { setAdet((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith(`${u.id}-`)))); setEk((x) => x.filter((y) => y !== u.id)) }} aria-label={`${u.ad} sil`}>Sil</button></td></tr> })}
            {acikHesap.length > 0 && <><tr className="k-bolum"><td colSpan={8}>TAKAS HESABI: denk olmayanlar</td></tr>
              {acikHesap.map((x) => <tr key={`${x.kim}-${x.boy}`}><td>{tarih(x.son_gun)}</td><td className="sol">{x.kim}</td><td colSpan={2}>{x.boy} KG</td><td colSpan={4} style={{ fontWeight: 700, color: x.fark > 0 ? 'var(--yesil-yazi)' : 'var(--kirmizi)' }}>{farkYaz(x.fark)}{x.fark > 0 ? ', onlardan alacağımız var' : ', onlara vereceğimiz var'}</td></tr>)}</>}
          </tbody>
        </table> : <table className="k-tablo k-fis-tablo">
          <thead><tr><th className="sol">Müşteri</th><th className="sol">Tüp</th><th>Emanette</th><th>Gelen</th></tr></thead>
          <tbody>
            {!gorunen.length && <tr><td colSpan={4} style={{ padding: 18 }}>{!emanetler ? 'Yükleniyor…' : q ? 'Bu isimde emanet yok.' : 'Müşteride emanet tüp yok.'}</td></tr>}
            {gorunen.map((x) => <tr key={eAnah(x)}><td className="sol">{adSoyad(x)}</td><td className="sol">{x.urun}</td><td><b>{x.emanette}</b></td><td>{kutu(eAnah(x), `${adSoyad(x)} ${x.urun} gelen`)}</td></tr>)}
          </tbody>
        </table>}
      </div>
      <div className="k-toplam k-fis-toplam">{takas ? <><span>{verilen} verilen</span><span>{alinan} alınan</span><b>{verilen || alinan ? farkYaz(verilen - alinan) : ''}</b></> : <span>{gelen} emanet geldi</span>}
        <button className="k-btn yesil" disabled={bekle || hatali || (takas ? !(verilen + alinan) : !gelen)} onClick={kaydet}>✓ {bekle ? 'Kaydediliyor…' : 'Fişi Kaydet'}</button></div>
    </div>
  )
}
