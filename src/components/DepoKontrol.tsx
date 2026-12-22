import { boy, kisaAd, tupSira } from '../lib/tup'
import { tarih } from '../lib/format'

// Sistemdeki tüp ile plasiyerin beyanı tutuyor mu: dolu ayrı, dolu + boş toplamı ayrı
export type Kontrol = {
  depo_id: number; urun_id: number; urun: string; tup: boolean; devir_gun: string | null; onceki_dolu: number | null; onceki_bos: number | null
  giren_dolu: number; cikan_dolu: number; giren_bos: number; cikan_bos: number; satis: number; bos_alinan: number; depozitli: number; emanet: number; emanet_iade: number; arizali: number
  olmali_dolu: number | null; olmali_bos: number | null; beyan_dolu: number | null; beyan_bos: number | null
}
const AD: Record<string, string> = { 2: '2 kg', '2 Marin': '2 marin', Uzun: '12 uzun', '12 İZO': '12 izomax', 'Şiş.': '12 şişman', 24: '24 kg', '24 PRO': '24 promax', 45: '45 sanayi', PR: '45 propan', DAM: 'Damacana' }
type Dolu = { ad: string; onceki: number; giren: number; cikan: number; satis: number; arizali: number; olmali: number; beyan: number | null }
type Toplam = { ad: string; onceki: number; giren: number; cikan: number; depozitli: number; emanet: number; olmali: number; beyan: number | null }

const topla = <T,>(l: T[], f: (x: T) => number) => l.reduce((t, x) => t + f(x), 0)
function hesap(satirlar: Kontrol[]) {
  const l = satirlar.filter((x) => x.devir_gun).sort((a, b) => tupSira(a.urun) - tupSira(b.urun) || a.urun_id - b.urun_id)
  const dolu: Dolu[] = l.map((x) => ({ ad: x.tup ? AD[kisaAd(x.urun)] ?? x.urun : x.urun, onceki: x.onceki_dolu!, giren: x.giren_dolu, cikan: x.cikan_dolu, satis: x.satis, arizali: x.arizali, olmali: x.olmali_dolu!, beyan: x.beyan_dolu }))
    .filter((x) => x.onceki || x.giren || x.cikan || x.satis || x.beyan)
  // Boşlar 12'lik uzun, şişman ve izomaxta ortak olduğu için toplam tüp boyuna göre bakılır; boşu hiç sayılmayan boy karşılaştırılmaz
  const boylar = ['2', '12', '24', '45', 'DAM', 'Diğer'].map((b) => ({ b, l: l.filter((x) => x.tup && boy(x.urun) === b) })).filter((x) => x.l.length && !(x.l.some((y) => y.beyan_dolu != null) && x.l.every((y) => y.beyan_bos == null)))
  const toplam: Toplam[] = boylar.map(({ b, l }) => ({
    ad: b === 'DAM' ? 'Damacana' : b === 'Diğer' ? b : `${b} kg`,
    onceki: topla(l, (x) => x.onceki_dolu! + x.onceki_bos!), giren: topla(l, (x) => x.giren_dolu + x.giren_bos), cikan: topla(l, (x) => x.cikan_dolu + x.cikan_bos),
    depozitli: topla(l, (x) => x.depozitli), emanet: topla(l, (x) => x.emanet - x.emanet_iade),
    olmali: topla(l, (x) => x.olmali_dolu! + x.olmali_bos!),
    beyan: l.some((x) => x.beyan_dolu != null) && l.some((x) => x.beyan_bos != null) ? topla(l, (x) => (x.beyan_dolu ?? x.olmali_dolu!) + (x.beyan_bos ?? x.olmali_bos!)) : null,
  })).filter((x) => x.onceki || x.giren || x.cikan || x.olmali || x.beyan)
  return { dolu, toplam, gunler: [...new Set(l.map((x) => x.devir_gun!))].sort() }
}

// Hesap alma ekranı için kısa sonuç: tutmayan kalemler; sayım yoksa ya da ilk sayımsa null
export function kontrolSonucu(satirlar: Kontrol[]) {
  const { dolu, toplam } = hesap(satirlar), f = (l: { ad: string; olmali: number; beyan: number | null }[]) => l.filter((x) => x.beyan != null && x.beyan !== x.olmali).map((x) => `${x.ad}: ${Math.abs(x.beyan! - x.olmali)} ${x.beyan! < x.olmali ? 'eksik' : 'fazla'}`)
  return [...dolu, ...toplam].some((x) => x.beyan != null) ? { dolu: f(dolu), toplam: f(toplam) } : null
}

// Hesap al penceresi: MAVA eklentisindeki oklu düzen, ürünler alt alta; boşu dönen tüplerin dolu + boş toplamı ayrı tabloda
const KASA_SIRA = ['Şiş.', 'Uzun', '2', '24', '45', 'PR', '12 İZO', '24 PRO', 'DAM']
const Say = ({ n, renk }: { n: number | null; renk?: string }) => <td className={n ? renk : 'sifir'}>{n ?? '—'}</td>
const Ok = () => <td className="ok" aria-hidden="true">⟶</td>
const FarkN = ({ o, b }: { o: number | null; b: number | null }) => { const f = b == null || o == null ? null : b - o; return <td className={`fark ${f == null ? 'sifir' : !f ? 'tam' : f < 0 ? 'eksik' : 'fazla'}`}>{f == null ? '—' : f > 0 ? `+${f}` : f < 0 ? `−${-f}` : 0}</td> }
export type OkluUrun = { id: number; ad: string; tup: boolean }
// Sayım gelmeden de sistemdeki rakamlar görünür; her akşam sayılan ürünler (standart) hareketi olmasa da listelenir
export function DepoOklu({ satirlar, standart, kisi, gun, geldi, beklenmez }: { beklenmez?: boolean; satirlar: Kontrol[]; standart: OkluUrun[]; kisi: string; gun: string; geldi: boolean }) {
  const bos = (u: OkluUrun): Kontrol => ({ depo_id: 0, urun_id: u.id, urun: u.ad, tup: u.tup, devir_gun: null, onceki_dolu: null, onceki_bos: null, giren_dolu: 0, cikan_dolu: 0, giren_bos: 0, cikan_bos: 0, satis: 0, bos_alinan: 0, depozitli: 0, emanet: 0, emanet_iade: 0, arizali: 0, olmali_dolu: null, olmali_bos: null, beyan_dolu: null, beyan_bos: null })
  const yer = (x: Kontrol) => { if (!x.tup) return 50; const i = KASA_SIRA.indexOf(kisaAd(x.urun)); return i < 0 ? 60 : i }
  const hareketli = (x: Kontrol) => !!(x.onceki_dolu || x.giren_dolu || x.cikan_dolu || x.satis || x.arizali || x.olmali_dolu)
  const hepsi = [...satirlar, ...standart.filter((u) => !satirlar.some((x) => x.urun_id === u.id)).map(bos)].sort((a, b) => yer(a) - yer(b) || a.urun_id - b.urun_id)
  const l = geldi ? hepsi.filter((x) => x.beyan_dolu != null) : hepsi.filter((x) => hareketli(x) || standart.some((u) => u.id === x.urun_id))
  const cikan = geldi ? hepsi.filter((x) => x.beyan_dolu == null && hareketli(x)) : []
  const { toplam, gunler } = hesap(satirlar)
  const devir = gunler.length ? `Devir · ${gunler.map((g) => tarih(g)).join(', ')}` : 'Önceki devir', cik = l.some((x) => x.cikan_dolu), ariz = l.some((x) => x.arizali), em = toplam.some((x) => x.emanet), tc = toplam.some((x) => x.cikan)
  const tutuyor = l.every((x) => x.olmali_dolu == null || x.beyan_dolu === x.olmali_dolu) && toplam.every((x) => x.beyan == null || x.beyan === x.olmali)
  const ok = <th className="ok" aria-hidden="true">→</th>
  const [renk, yazi] = !geldi ? ['turuncu', gunler.length ? `${beklenmez ? 'Sayım girilmedi.' : 'Depo sayımı henüz gelmedi.'} Sistemdeki rakamları görüyorsunuz.` : 'Bu depo henüz hiç sayılmadı. Şimdilik yalnız günün hareketleri görünüyor.']
    : !gunler.length ? ['turuncu', 'İlk sayım alındı. Fark bir sonraki sayımdan itibaren çıkar.'] : tutuyor ? ['yesil', 'Depo tutuyor.'] : ['kirmizi', 'Depoda fark var.']
  return (
    <>
      {cikan.length > 0 && <p className="ho-bilgi">Sayılmayan ürünler: {cikan.map((x) => x.urun).join(', ')}</p>}
      <div className={`uyari ${renk}`}><b>{yazi}</b></div>
      <div className="ho-kay"><table className="ho-tablo">
        <thead><tr><th>Dolu</th><th>{devir}</th>{ok}<th>Transfer giren</th>{ok}{cik && <><th>Çıkan</th>{ok}</>}<th>Satılan</th>{ok}{ariz && <><th>Arızalı alınan</th>{ok}</>}<th>Devir · {tarih(gun)}</th>{ok}<th>{kisi}</th><th>Fark</th></tr></thead>
        <tbody>{l.map((x) => <tr key={x.urun_id}><td>{x.urun}</td><Say n={x.onceki_dolu} renk="mavi" /><Ok /><Say n={x.giren_dolu} renk="yesil" /><Ok />{cik && <><Say n={x.cikan_dolu} renk="turuncu" /><Ok /></>}<Say n={x.satis} renk="turuncu" /><Ok />{ariz && <><Say n={x.arizali} renk="yesil" /><Ok /></>}<td className="koyu">{x.olmali_dolu ?? '—'}</td><Ok /><td className="koyu">{x.beyan_dolu ?? '—'}</td><FarkN o={x.olmali_dolu} b={x.beyan_dolu} /></tr>)}</tbody>
      </table></div>
      {toplam.length > 0 && <div className="ho-kay"><table className="ho-tablo">
        <thead><tr><th>Dolu + boş toplamı</th><th>{devir}</th>{ok}<th>Giren</th>{ok}{tc && <><th>Çıkan</th>{ok}</>}<th>Depozitli</th>{ok}{em && <><th>Emanet</th>{ok}</>}<th>Devir · {tarih(gun)}</th>{ok}<th>{kisi}</th><th>Fark</th></tr></thead>
        <tbody>{toplam.map((x) => <tr key={x.ad}><td>{x.ad.toLocaleUpperCase('tr-TR')} TÜP</td><Say n={x.onceki} renk="mavi" /><Ok /><Say n={x.giren} renk="yesil" /><Ok />{tc && <><Say n={x.cikan} renk="turuncu" /><Ok /></>}<Say n={x.depozitli} renk="turuncu" /><Ok />{em && <><Say n={x.emanet} renk="turuncu" /><Ok /></>}<td className="koyu">{x.olmali}</td><Ok /><td className="koyu">{x.beyan ?? '—'}</td><FarkN o={x.olmali} b={x.beyan} /></tr>)}</tbody>
      </table></div>}
    </>
  )
}
