import { Fragment, useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih } from '../lib/format'
import { ORTAK_BOS } from '../lib/tup'
import { hesapla } from '../lib/hesapla'

type Depo = { id: number; ad: string; tur: string }
type Urun = { id: number; ad: string; takip: boolean; ortak: number | null; grup: string }
type Satir = { urun_id: number; dolu?: number; bos?: number }
type Acilis = { depo_id: number; gun: string; satirlar: Satir[]; aciklama: string | null }
const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)

// Depo ilk kez kullanılırken içindeki ürünler: adetler açılış gününün sabahında depoda olanlardır, stok o günden başlar
export default function DepoAcilis({ depolar, urunler }: { depolar: Depo[]; urunler: Urun[] }) {
  const [kayit, setKayit] = useState<Acilis[] | null>(null)
  const [depo, setDepo] = useState<number | ''>('')
  const [gun, setGun] = useState(gunIst())
  const [aciklama, setAciklama] = useState('')
  const [adet, setAdet] = useState<Record<string, string>>({})
  const [degisti, setDegisti] = useState(false)
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [bekle, setBekle] = useState(false)
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('depo_acilis').select('depo_id, gun, satirlar, aciklama')
    if (error) { hataKaydet(error); setMesaj(['hata', hataMetni(error)]) } else setKayit((data ?? []) as Acilis[])
  }, [])
  useEffect(() => { void yukle() }, [yukle])

  const eski = kayit?.find((k) => k.depo_id === depo), ad = depolar.find((d) => d.id === depo)?.ad
  // Depozito satırları mal değil, stokları yoktur
  const l = urunler.filter((u) => !/DEPOZİT|İADESİ/.test(u.ad)), diger = l.filter((u) => !u.takip)
  // Uzun, boşunu paylaştığı şişmanın hemen üstünde durur; boş kutusu ikisine ortaktır
  const tuplu = l.filter((u) => u.takip && !u.ortak).flatMap((u) => [...l.filter((x) => x.takip && x.ortak === u.id), u])
  const bosHucre = (u: Urun, i: number) => {
    if (tuplu[i - 1]?.ortak === u.id) return null
    if (!u.ortak) return <td>{kutu(u, 'bos')}</td>
    return <td rowSpan={2}><small style={{ display: 'block', fontWeight: 700 }}>{ORTAK_BOS}</small>{kutu(tuplu[i + 1], 'bos')}</td>
  }
  const ac = (id: number) => {
    if (id === depo || (degisti && !confirm(`${ad} için yazdıklarınız kaydedilmedi. Vazgeçip başka depoya geçilsin mi?`))) return
    const k = kayit?.find((x) => x.depo_id === id), a: Record<string, string> = {}
    for (const s of k?.satirlar ?? []) { if (s.dolu) a[`${s.urun_id}-dolu`] = String(s.dolu); if (s.bos) a[`${s.urun_id}-bos`] = String(s.bos) }
    setDepo(id); setAdet(a); setAciklama(k?.aciklama ?? ''); if (k) setGun(k.gun); setDegisti(false); setMesaj(null)
  }
  const girildi = (id: number) => !!kayit?.some((k) => k.depo_id === id)
  const sayi = (k: string) => (adet[k]?.trim() ? hesapla(adet[k]) : 0)
  const kotu = (k: string) => { const n = sayi(k); return n == null || n < 0 }
  const topla = (us: Urun[], a: string) => us.reduce((t, u) => t + (sayi(`${u.id}-${a}`) ?? 0), 0)
  const hatali = Object.keys(adet).some(kotu), toplam = topla(l, 'dolu') + topla(l, 'bos')

  const kaydet = async () => {
    const satirlar = l.map((u) => ({ urun_id: u.id, dolu: sayi(`${u.id}-dolu`) ?? 0, ...(u.takip && !u.ortak ? { bos: sayi(`${u.id}-bos`) ?? 0 } : {}) })).filter((s) => s.dolu || s.bos)
    if (!confirm(`${ad} deposu ${tarih(gun)} sabahı şu ürünlerle ${eski ? 'düzeltilecek' : 'açılacak'}:\n\nTüp ve damacana: ${topla(tuplu, 'dolu')} dolu, ${topla(tuplu, 'bos')} boş\nDiğer ürünler: ${topla(diger, 'dolu')} adet\n\nBoş bıraktığınız ürünler 0 sayılır. Kaydedilsin mi?`)) return
    setBekle(true); setMesaj(null)
    const { error } = await sb.rpc('depo_acilis_kaydet', { p: { depo_id: depo, gun, aciklama: aciklama.trim(), satirlar } })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj(['hata', hataMetni(error)]); return }
    setDegisti(false); setMesaj(['tamam', `✓ ${ad} açılış fişi kaydedildi. Sıradaki depoyu listeden seçebilirsiniz.`]); void yukle()
  }
  const kutu = (u: Urun, a: 'dolu' | 'bos') => {
    const k = `${u.id}-${a}`
    return <input className={`k-kutu${kotu(k) ? ' asan' : ''}`} inputMode="numeric" placeholder="0" aria-label={`${u.ad} ${u.takip ? (a === 'dolu' ? 'dolu' : 'boş') : 'adet'}`} value={adet[k] ?? ''} onFocus={(e) => e.target.select()}
      onChange={(e) => { setMesaj(null); setDegisti(true); setAdet((x) => ({ ...x, [k]: e.target.value })) }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault(); const h = [...(e.currentTarget.closest('.k-acilis')?.querySelectorAll<HTMLInputElement>('table input') ?? [])]; h[h.indexOf(e.currentTarget) + 1]?.focus()
      }} />
  }
  let grup = ''
  return (
    <div className="k-fis-govde k-acilis">
      {mesaj && <div className={`k-mesaj ${mesaj[0]}`} role="status">{mesaj[1]}</div>}
      <div className="k-acilis-ust">
        <label>Depo <select className="k-kutu" value={depo} disabled={!kayit} onChange={(e) => { const id = Number(e.target.value); if (id) ac(id) }}>
          <option value="">Depo seçin</option>
          {([['ana', 'Ana depo'], ['plasiyer', 'Plasiyer depoları'], ['arac', 'Araçlar']] as const).map(([t, baslik]) => (
            <optgroup key={t} label={baslik}>{depolar.filter((d) => d.tur === t).map((d) => <option key={d.id} value={d.id}>{girildi(d.id) ? '✓ ' : ''}{d.ad}</option>)}</optgroup>
          ))}
        </select></label>
        {depo ? <>
          <label>Açılış tarihi <input type="date" className="k-kutu" value={gun} min={gunIst(31)} max={gunIst()} onChange={(e) => { if (e.target.value) { setGun(e.target.value); setDegisti(true) } }} /></label>
          <label className="genis">Açıklama <input className="k-kutu" value={aciklama} onChange={(e) => { setAciklama(e.target.value); setDegisti(true) }} /></label>
          <span>Bu günün <b>sabahı</b>, satış başlamadan önce depoda olanları yazın.</span>
        </> : <span>✓ işaretli depoların açılışı girilmiş.</span>}
        {kayit && <span className="sag">{depolar.filter((d) => girildi(d.id)).length} / {depolar.length} depo girildi</span>}
      </div>
      {depo && <>
        <div className="k-liste k-acilis-listeler">
          <table className="k-tablo k-fis-tablo">
            <thead><tr><th className="sol">TÜP VE DAMACANA</th><th>Dolu</th><th>Boş</th></tr></thead>
            <tbody>{tuplu.map((u, i) => <tr key={u.id}><td className="sol">{u.ad}</td><td>{kutu(u, 'dolu')}</td>{bosHucre(u, i)}</tr>)}</tbody>
          </table>
          <table className="k-tablo k-fis-tablo">
            <thead><tr><th className="sol">DİĞER ÜRÜNLER</th><th>Adet</th></tr></thead>
            <tbody>{diger.map((u) => { const bas = u.grup !== grup; grup = u.grup; return <Fragment key={u.id}>{bas && <tr className="k-bolum"><td colSpan={2}>{u.grup}</td></tr>}<tr><td className="sol">{u.ad}</td><td>{kutu(u, 'dolu')}</td></tr></Fragment> })}</tbody>
          </table>
        </div>
        <div className="k-toplam k-fis-toplam"><span>Tüp ve damacana: {topla(tuplu, 'dolu')} dolu, {topla(tuplu, 'bos')} boş</span><span>Diğer: {topla(diger, 'dolu')} adet</span>
          <button type="button" className="k-btn yesil" disabled={bekle || hatali || !toplam || (!!eski && !degisti)} onClick={kaydet}>✓ {bekle ? 'Kaydediliyor…' : eski ? 'Açılışı Düzelt' : 'Açılışı Kaydet'}</button></div>
      </>}
    </div>
  )
}
