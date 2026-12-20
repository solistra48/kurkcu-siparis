import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import FisStokAra from '../components/FisStokAra'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih } from '../lib/format'
import { hesapla } from '../lib/hesapla'

type Depo = { id: number; ad: string; tur: string }
type Urun = { id: number; kod: string | null; ad: string; birim: string; takip: boolean; bolum: string; grup: string }
type Satir = { urun_id: number; dolu?: number; bos?: number }
type Acilis = { depo_id: number; gun: string; satirlar: Satir[]; aciklama: string | null }
type Alan = 'dolu' | 'bos'
const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)

// Depo ilk kez kullanılırken içindeki ürünler: adetler açılış gününün sabahında depoda olanlardır, stok o günden başlar. Düzeni depo fişiyle aynıdır.
export default function DepoAcilis({ depolar, urunler, bolumler }: { depolar: Depo[]; urunler: Urun[]; bolumler: readonly (readonly [string, string])[] }) {
  const [kayit, setKayit] = useState<Acilis[] | null>(null)
  const [depo, setDepo] = useState<number | ''>('')
  const [gun, setGun] = useState(gunIst())
  const [aciklama, setAciklama] = useState('')
  const [ek, setEk] = useState<number[]>([])
  const [adet, setAdet] = useState<Record<string, string>>({})
  const [degisti, setDegisti] = useState(false)
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [bekle, setBekle] = useState(false)
  const arama = useRef<HTMLInputElement>(null), odak = useRef<string | null>(null), kutular = useRef<Record<string, HTMLInputElement | null>>({})
  const yukle = useCallback(async () => {
    const { data, error } = await sb.from('depo_acilis').select('depo_id, gun, satirlar, aciklama')
    if (error) { hataKaydet(error); setMesaj(['hata', hataMetni(error)]) } else setKayit((data ?? []) as Acilis[])
  }, [])
  useEffect(() => { void yukle() }, [yukle])
  useEffect(() => { if (odak.current) { const k = kutular.current[odak.current]; odak.current = null; k?.focus(); k?.scrollIntoView({ block: 'nearest' }) } })

  const girildi = (id: number) => !!kayit?.some((k) => k.depo_id === id)
  const eski = kayit?.find((k) => k.depo_id === depo), ad = depolar.find((d) => d.id === depo)?.ad
  const stoklar = urunler.filter((u) => !/DEPOZİT|İADESİ/.test(u.ad)) // depozito satırları mal değil, stokları yoktur
  const satirlar = stoklar.filter((u) => ek.includes(u.id))
  const ac = (id: number | '') => {
    if (id === depo || (degisti && (depo || girildi(Number(id))) && ek.length && !confirm(`${ad ?? 'Fişe'} ${ad ? 'için ' : ''}yazdıklarınız kaydedilmedi. Vazgeçip başka depoya geçilsin mi?`))) return
    setDepo(id); setMesaj(null)
    const k = kayit?.find((x) => x.depo_id === id)
    if (!k && !depo) return // depo seçmeden ürün yazılmaya başlandıysa kalır
    const a: Record<string, string> = {}
    for (const s of k?.satirlar ?? []) { a[`${s.urun_id}-dolu`] = String(s.dolu ?? 0); a[`${s.urun_id}-bos`] = String(s.bos ?? 0) }
    setAdet(a); setEk((k?.satirlar ?? []).filter((s) => s.dolu || s.bos).map((s) => s.urun_id)); setAciklama(k?.aciklama ?? ''); if (k) setGun(k.gun); setDegisti(false)
  }
  const degis = () => { setMesaj(null); setDegisti(true) }
  const sec = (u: Urun) => { if (!ek.includes(u.id)) { degis(); setEk((x) => [...x, u.id]) } odak.current = `${u.id}-dolu` }
  const sil = (u: Urun) => { degis(); setAdet(({ [`${u.id}-dolu`]: _d, [`${u.id}-bos`]: _b, ...x }) => x); setEk((x) => x.filter((y) => y !== u.id)) }
  const temizle = () => { if (satirlar.length > 1 && !confirm('Fişteki bütün satırlar temizlensin mi?')) return; degis(); setAdet({}); setEk([]); setAciklama('') }
  const sayi = (u: Urun, a: Alan) => { const v = adet[`${u.id}-${a}`]; return a === 'bos' && !u.takip ? 0 : v?.trim() ? hesapla(v) : 0 }
  const kotu = (u: Urun, a: Alan) => { const n = sayi(u, a); return n == null || n < 0 }
  const topla = (a: Alan) => satirlar.reduce((t, u) => t + (sayi(u, a) ?? 0), 0)

  const kaydet = async () => {
    if (!depo) { setMesaj(['hata', 'Depo seçin.']); return }
    const yanlis = satirlar.find((u) => kotu(u, 'dolu') || kotu(u, 'bos'))
    if (yanlis) { setMesaj(['hata', `${yanlis.ad} için adet hatalı.`]); return }
    if (!confirm(`${ad} deposu ${tarih(gun)} sabahı bu fişle ${eski ? 'düzeltilecek' : 'açılacak'}: ${satirlar.length} ürün, ${topla('dolu')} dolu, ${topla('bos')} boş.\n\nFişe eklemediğiniz ürünler 0 sayılır. Kaydedilsin mi?`)) return
    setBekle(true); setMesaj(null)
    const { error } = await sb.rpc('depo_acilis_kaydet', { p: { depo_id: depo, gun, aciklama: aciklama.trim(), satirlar: satirlar.map((u) => ({ urun_id: u.id, dolu: sayi(u, 'dolu'), ...(u.takip ? { bos: sayi(u, 'bos') } : {}) })) } })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj(['hata', hataMetni(error)]); return }
    await yukle()
    setDepo(''); setEk([]); setAdet({}); setAciklama(''); setDegisti(false); setMesaj(['tamam', `✓ ${ad} açılış fişi kaydedildi. Sıradaki depoyu seçebilirsiniz.`])
  }
  const kutu = (u: Urun, a: Alan) => {
    const k = `${u.id}-${a}`
    return <input ref={(e) => { kutular.current[k] = e }} className={`k-kutu${kotu(u, a) ? ' asan' : ''}`} inputMode="numeric" placeholder="0" aria-label={`${u.ad} ${a === 'bos' ? 'boş' : 'dolu'}`} value={adet[k] ?? ''} onFocus={(e) => e.target.select()}
      onChange={(e) => { degis(); setAdet((x) => ({ ...x, [k]: e.target.value })) }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (a === 'dolu' && u.takip ? kutular.current[`${u.id}-bos`] : arama.current)?.focus() } }} />
  }
  return (
    <div className="k-fis-govde k-acilis">
      <div className="k-fis-ust">
        <label>Tarih</label><input type="date" className="k-kutu" value={gun} min={gunIst(31)} max={gunIst()} onChange={(e) => { if (e.target.value) { setGun(e.target.value); degis() } }} aria-label="Açılış tarihi" />
        <label>İşlem</label><input className="k-kutu salt" readOnly value="AÇILIŞ" aria-label="İşlem" />
        <label>Depo</label>
        <select className="k-kutu" value={depo} disabled={!kayit} onChange={(e) => ac(Number(e.target.value) || '')} aria-label="Depo">
          <option value="">Seçin</option>
          {([['ana', 'Ana depo'], ['arac', 'Araçlar'], ['plasiyer', 'Plasiyer depoları']] as const).map(([t, baslik]) => (
            <optgroup key={t} label={baslik}>{depolar.filter((d) => d.tur === t).map((d) => <option key={d.id} value={d.id}>{girildi(d.id) ? '✓ ' : ''}{d.ad}</option>)}</optgroup>
          ))}
        </select>
        <label>Evrak Açıklama</label><input className="k-kutu" value={aciklama} onChange={(e) => { setAciklama(e.target.value); degis() }} aria-label="Evrak Açıklama" />
      </div>
      <FisStokAra kutu={arama} urunler={stoklar} ekli={ek} sec={sec} />
      <p className="k-acilis-not"><span>Seçtiğiniz günün <b>sabahı</b>, satış başlamadan önce depoda olanları yazın.</span>{kayit && <b className="sag">{depolar.filter((d) => girildi(d.id)).length} / {depolar.length} depo girildi (✓)</b>}</p>
      {mesaj && <div className={`k-mesaj ${mesaj[0]}`} role="status">{mesaj[1]}</div>}
      <div className="k-liste">
        <table className="k-tablo k-fis-tablo">
          <thead><tr><th style={{ width: 46 }}>NO</th><th>Stok Kodu</th><th className="sol">Stok Adı</th><th>Dolu / Adet</th><th>Boş</th><th>Birim</th><th>İşlem</th></tr></thead>
          <tbody>
            {!satirlar.length && <tr><td colSpan={7} style={{ padding: 18 }}>{urunler.length ? "Stok Ara'dan ürün seçin ya da adını yazıp Enter'a basın." : 'Yükleniyor…'}</td></tr>}
            {bolumler.map(([b, baslik]) => {
              const l = satirlar.filter((u) => u.bolum === b)
              return !l.length ? null : <Fragment key={b}>
                <tr className="k-bolum"><td colSpan={7}>{baslik}</td></tr>
                {l.map((u) => (
                  <tr key={u.id} className={sayi(u, 'dolu') || sayi(u, 'bos') ? 'secili' : ''}>
                    <td>{satirlar.indexOf(u) + 1}</td><td>{u.kod}</td><td className="sol">{u.ad}</td><td>{kutu(u, 'dolu')}</td><td>{u.takip && kutu(u, 'bos')}</td><td>{u.birim}</td>
                    <td><button className="k-btn kirmizi" onClick={() => sil(u)} aria-label={`${u.ad} sil`}>Sil</button></td>
                  </tr>
                ))}
              </Fragment>
            })}
          </tbody>
        </table>
      </div>
      <div className="k-toplam k-fis-toplam"><span>Toplamlar</span><span>{topla('dolu').toLocaleString('tr-TR')} dolu</span><span>{topla('bos').toLocaleString('tr-TR')} boş</span>
        <button className="k-btn kirmizi" disabled={!ek.length && !aciklama} onClick={temizle}>Temizle</button>
        <button className="k-btn yesil" disabled={bekle || !satirlar.length || (!!eski && !degisti)} onClick={kaydet}>✓ {bekle ? 'Kaydediliyor…' : eski ? 'Fişi Düzelt' : 'Fişi Kaydet'}</button></div>
    </div>
  )
}
