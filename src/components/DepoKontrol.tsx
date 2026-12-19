import { boy, kisaAd, tupSira } from '../lib/tup'
import { tarih } from '../lib/format'
import './depoRapor.css'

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

const Fark = ({ o, b }: { o: number; b: number | null }) => {
  if (b == null) return <>—</>
  const f = b - o
  return <b className={f < 0 ? 'eksik' : f > 0 ? 'fazla' : 'tam'}>{f === 0 ? 'Tam' : `${f > 0 ? '+' : ''}${f}`}</b>
}
// Tek satırlık sonuç: toplam ve tutmayan kalemler
function Sonuc({ ad, l }: { ad: string; l: { ad: string; olmali: number; beyan: number | null }[] }) {
  const s = l.filter((x) => x.beyan != null), farkli = s.filter((x) => x.beyan !== x.olmali)
  return (
    <div className={`dk-sonuc${!s.length ? '' : farkli.length ? ' kotu' : ' iyi'}`}>
      <b>{ad}</b>
      {!s.length ? <span>Sayım bekleniyor</span> : <>
        <span>Olması gereken {topla(s, (x) => x.olmali)} · Beyan {topla(s, (x) => x.beyan!)}</span>
        <span className="dk-fark">{!farkli.length ? '✓ Tutuyor' : farkli.map((x) => { const f = x.beyan! - x.olmali; return `${x.ad}: ${Math.abs(f)} ${f < 0 ? 'eksik' : 'fazla'}` }).join(' · ')}</span>
      </>}
    </div>
  )
}
const eksi = (n: number) => (n ? `${n > 0 ? '−' : '+'}${Math.abs(n)}` : '')

export default function DepoKontrol({ satirlar, gonderildi, acik }: { satirlar: Kontrol[]; gonderildi: boolean; acik?: boolean }) {
  const { dolu, toplam, gunler } = hesap(satirlar)
  if (!dolu.length && !toplam.length) return gonderildi ? <p className="dk-ilk">İlk sayım. Karşılaştırma bir sonraki sayımda başlar.</p> : null
  const ariz = dolu.some((x) => x.arizali)
  return (
    <div className="dk">
      <Sonuc ad="Dolu" l={dolu} />
      <Sonuc ad="Dolu + boş toplamı" l={toplam} />
      <details open={acik}>
        <summary>Hesabı göster</summary>
        <p>Önceki sayım: {gunler.map((g) => tarih(g)).join(', ')}</p>
        <h3>Dolu</h3>
        <div className="dk-kay"><table>
          <thead><tr><th>Ürün</th><th>Önceki</th><th>Giren</th><th>Çıkan</th><th>Satış</th>{ariz && <th>Arızalı</th>}<th>Olmalı</th><th>Beyan</th><th>Fark</th></tr></thead>
          <tbody>{dolu.map((x) => <tr key={x.ad}><td>{x.ad}</td><td>{x.onceki}</td><td>{x.giren ? `+${x.giren}` : ''}</td><td>{eksi(x.cikan)}</td><td>{eksi(x.satis)}</td>{ariz && <td>{x.arizali ? `+${x.arizali}` : ''}</td>}<td><b>{x.olmali}</b></td><td>{x.beyan ?? '—'}</td><td><Fark o={x.olmali} b={x.beyan} /></td></tr>)}</tbody>
        </table></div>
        {toplam.length > 0 && <>
          <h3>Dolu + boş toplamı</h3>
          <div className="dk-kay"><table>
            <thead><tr><th>Tüp</th><th>Önceki</th><th>Giren</th><th>Çıkan</th><th>Depoz.</th><th>Emanet</th><th>Olmalı</th><th>Beyan</th><th>Fark</th></tr></thead>
            <tbody>{toplam.map((x) => <tr key={x.ad}><td>{x.ad}</td><td>{x.onceki}</td><td>{x.giren ? `+${x.giren}` : ''}</td><td>{eksi(x.cikan)}</td><td>{eksi(x.depozitli)}</td><td>{eksi(x.emanet)}</td><td><b>{x.olmali}</b></td><td>{x.beyan ?? '—'}</td><td><Fark o={x.olmali} b={x.beyan} /></td></tr>)}</tbody>
          </table></div>
          <p>Satılan dolunun yerine boşu geldiği için satış toplamı değiştirmez. Depozitli ve emanet kalan tüpler toplamdan düşer. Müşteriden alınan arızalı tüp dolu sayılır.</p>
        </>}
      </details>
    </div>
  )
}

// Günlük Kasa'daki büyük görünüm: ürünler alt alta
const FarkB = ({ o, b }: { o: number; b: number | null }) => {
  if (b == null) return <td className="db-fark">—</td>
  const f = b - o
  return <td className={`db-fark ${f < 0 ? 'eksik' : f > 0 ? 'fazla' : 'tam'}`}>{f === 0 ? 'Tam' : `${Math.abs(f)} ${f < 0 ? 'eksik' : 'fazla'}`}</td>
}
const arti = (n: number) => (n ? `+${n}` : '')
export function DepoBuyuk({ satirlar }: { satirlar: Kontrol[] }) {
  const { dolu, toplam, gunler } = hesap(satirlar)
  if (!dolu.length && !toplam.length) return <p className="db-bilgi">Bu depo ilk kez sayıldı. Karşılaştırma bir sonraki sayımda başlar.</p>
  return (
    <>
      <div className="db-kay"><table className="db-tablo">
        <thead><tr><th>DOLU</th><th>Önceki dolu</th><th>Giren</th><th>Çıkan</th><th>Satış</th><th>Arızalı alınan</th><th>Olması gereken</th><th>Plasiyerin beyanı</th><th>FARK</th></tr></thead>
        <tbody>{dolu.map((x) => <tr key={x.ad}><td>{x.ad.toLocaleUpperCase('tr-TR')}</td><td>{x.onceki}</td><td>{arti(x.giren)}</td><td>{eksi(x.cikan)}</td><td>{eksi(x.satis)}</td><td>{arti(x.arizali)}</td><td><b>{x.olmali}</b></td><td><b>{x.beyan ?? '—'}</b></td><FarkB o={x.olmali} b={x.beyan} /></tr>)}</tbody>
      </table></div>
      {toplam.length > 0 && <div className="db-kay"><table className="db-tablo">
        <thead><tr><th>DOLU + BOŞ TOPLAMI</th><th>Önceki toplam</th><th>Giren</th><th>Çıkan</th><th>Depozitli</th><th>Emanet</th><th>Olması gereken</th><th>Plasiyerin beyanı</th><th>FARK</th></tr></thead>
        <tbody>{toplam.map((x) => <tr key={x.ad}><td>{x.ad.toLocaleUpperCase('tr-TR')}</td><td>{x.onceki}</td><td>{arti(x.giren)}</td><td>{eksi(x.cikan)}</td><td>{eksi(x.depozitli)}</td><td>{eksi(x.emanet)}</td><td><b>{x.olmali}</b></td><td><b>{x.beyan ?? '—'}</b></td><FarkB o={x.olmali} b={x.beyan} /></tr>)}</tbody>
      </table></div>}
      <p className="db-bilgi">Önceki sayım: {gunler.map((g) => tarih(g)).join(', ')}. 12 kg boşları uzun, şişman ve izomaxta ortak olduğu için dolu + boş toplamı boya göre hesaplanır.</p>
    </>
  )
}
