import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { bugunIst, oku, sayimTaslagi } from '../lib/depoKuyruk'
import { MERKEZ_DEPO } from '../lib/merkez'
import { boy, kisaAd, tupSira } from '../lib/tup'
import { hesapla } from '../lib/hesapla'
import { DepoOklu, kontrolSonucu, type Kontrol } from '../components/DepoKontrol'
import DepoRapor, { SECMELI } from '../components/DepoRapor'
import { TURLER, TUR_AD, BOYLAR, BOY_AD } from './TupHesabi'
import './klasik.css'
import './tupHesabi.css'

// Bütün depolar tek sayfada: seçilen günün içeriği, sayımı ve farkı. Sayım da buradan girilir. Sayılmayan depoda son sayım ve sonrasındaki hareketlerden kalan görünür.
// Ana depo ve araçları sayılmaz: açılış fişi + depo fişleriyle mevcut yürür; kontrol edilip tiklenince dolusu o günün sayımı olur. Boşlar bütün ana depo için toplu satırında elle yazılır.
export type DepoBolum = 'ana' | 'diger'
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }
type Durum = { depo_id: number; urun_id: number; devir_gun: string | null; beklenen_dolu: number; beklenen_bos: number; beklenen_arizali: number; sayilan_dolu: number | null; sayilan_bos: number | null; sayilan_arizali: number | null }
type Gonderim = { depo_id: number; zaman: string; islem_notu: string | null; tikli: boolean }
type Satir = { depo: number; sayildi: boolean; tur: string; boy: string; dolu: number; bos: number; arizali: number }
const HEP = new Set(['d2', 'dUzun', 'dŞiş.', 'd24', 'dDAM', 'b2', 'b12', 'b24', 'b45', 'bDAM']) // boş olsa da duran sütunlar
const yaz = (n: number) => (n ? n.toLocaleString('tr-TR') : '')

// bolum verilirse Günlük Kasa'nın içinde açılır: yalnız o tablo görünür, tarih kasadan gelir
export default function Depolar({ ilkGun, bolum, degisti, kapat }: { ilkGun?: string; bolum?: DepoBolum; degisti?: () => void; kapat?: () => void }) {
  const [gun, setGun] = useState(/^\d{4}-\d\d-\d\d$/.test(ilkGun ?? '') ? ilkGun! : bugunIst())
  const [v, setV] = useState<{ depolar: Depo[]; l: Satir[]; kontrol: Kontrol[]; gon: Gonderim[]; urunler: { id: number; ad: string }[]; son: Record<number, string>; bosSayim: Record<string, { adet: number; zaman: string }> } | null>(null)
  const [secili, setSecili] = useState<number | null>(null)
  const [sayAcik, setSayAcik] = useState(false)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState<number | null>(null)
  const [tikHata, setTikHata] = useState('')
  const [bosYazi, setBosYazi] = useState<Record<string, string>>({}) // ana deponun toplu boşu, henüz kaydedilmemiş
  const [cekMesaj, setCekMesaj] = useState<{ hata: boolean; m: string } | null>(null)
  const [bosMesaj, setBosMesaj] = useState('')
  const yukle = useCallback(async () => {
    const [d, s, u, k, g, bs] = await Promise.all([
      sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).eq('sayim_disi', false).order('id'), sb.rpc('depo_durum', { p_gun: gun }), sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true),
      sb.rpc('depo_kontrol', { p_gun: gun }), sb.from('depo_sayim_gonderim').select('depo_id, zaman, islem_notu, tikli').eq('gun', gun),
      sb.from('ana_bos_sayim').select('boy, adet, zaman').eq('gun', gun),
    ])
    const e = d.error ?? s.error ?? u.error ?? k.error ?? g.error ?? bs.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const ad = new Map((u.data as { id: number; ad: string }[]).map((x) => [x.id, x.ad]))
    const say = (sayilan: number | null, beklenen: number, devir: string | null) => sayilan ?? (devir ? beklenen : Math.max(0, beklenen)) // hiç sayılmamış depoda eksi adet gösterilmez
    setHata('')
    const son: Record<number, string> = {}
    for (const x of (s.data ?? []) as Durum[]) if (x.devir_gun && x.devir_gun > (son[x.depo_id] ?? '')) son[x.depo_id] = x.devir_gun
    setV({ son, bosSayim: Object.fromEntries((bs.data ?? []).map((x) => [x.boy as string, { adet: x.adet as number, zaman: x.zaman as string }])), kontrol: (k.data ?? []) as Kontrol[], gon: g.data as Gonderim[], urunler: (u.data as { id: number; ad: string }[]).sort((a, b) => tupSira(a.ad) - tupSira(b.ad)), depolar: d.data as Depo[], l: ((s.data ?? []) as Durum[]).filter((x) => ad.has(x.urun_id)).map((x) => ({ depo: x.depo_id, sayildi: !!x.devir_gun || x.sayilan_dolu != null, tur: kisaAd(ad.get(x.urun_id)!), boy: boy(ad.get(x.urun_id)!), dolu: say(x.sayilan_dolu, x.beklenen_dolu, x.devir_gun), bos: say(x.sayilan_bos, x.beklenen_bos, x.devir_gun), arizali: Math.max(0, x.sayilan_arizali ?? x.beklenen_arizali) })) })
  }, [gun])
  useEffect(() => { setV(null); setTikHata(''); setBosYazi({}); setBosMesaj(''); setCekMesaj(null); void yukle() }, [yukle])

  const kaydedildi = async () => { await yukle(); degisti?.() }

  const l = v?.l ?? [], depolar = v?.depolar ?? []
  const ana = depolar.filter((d) => d.ana_depo).sort((a, b) => Number(a.tur === 'ana') - Number(b.tur === 'ana')), diger = depolar.filter((d) => !d.ana_depo)
  const dolular = TURLER.filter((c) => HEP.has(`d${c}`) || l.some((x) => x.tur === c && x.dolu)), boslar = BOYLAR.filter((c) => HEP.has(`b${c}`) || l.some((x) => x.boy === c && x.bos))
  const girilir = gun >= bugunIst(6) && gun <= bugunIst()
  const anaIds = ana.map((d) => d.id)
  const topla = (ids: number[], a: 'dolu' | 'bos', f: (x: Satir) => boolean) => l.reduce((t, x) => t + (ids.includes(x.depo) && f(x) ? x[a] : 0), 0)
  const tup = (x: Satir) => x.boy !== 'DAM'
  const bosKaydet = async () => {
    setBekle(0); setTikHata(''); setBosMesaj('')
    const { error } = await sb.rpc('ana_bos_kaydet', { p_gun: gun, p: Object.entries(bosYazi).map(([b, x]) => ({ boy: b, adet: x.trim() ? hesapla(x) : null })) })
    if (error) { hataKaydet(error); setTikHata(hataMetni(error)) } else { setBosYazi({}); await kaydedildi(); setBosMesaj('✓ Boşlar kaydedildi') }
    setBekle(null)
  }
  const bosYanlis = Object.values(bosYazi).some((x) => { const n = x.trim() ? hesapla(x) : 0; return n == null || n < 0 })
  // Ana deponun toplu boşu: soluk rakam programdaki adet, yazılan onun yerine geçer
  const bosKutu = (c: string, girilir: boolean) => {
    const say = v?.bosSayim[c], satir = (v?.kontrol ?? []).filter((x) => anaIds.includes(x.depo_id) && x.devir_gun && x.tup && boy(x.urun) === c)
    const simdi = topla(anaIds, 'bos', (x) => x.boy === c), fark = say ? satir.reduce((t, x) => t + (x.beyan_bos == null ? 0 : x.beyan_bos - x.olmali_bos!), 0) : null
    return <>{girilir ? <input className={`k-kutu dp-bos${say || bosYazi[c] != null ? ' yazili' : ''}`} type="text" inputMode="numeric" autoComplete="off" aria-label={`Ana depo ${BOY_AD[c]} boş`} placeholder={String(simdi)} value={bosYazi[c] ?? (say ? String(simdi) : '')}
      onFocus={(e) => e.target.select()} onChange={(e) => { setBosMesaj(''); setBosYazi((x) => ({ ...x, [c]: e.target.value })) }}
      onKeyDown={(e) => { if (e.key !== 'Enter') return; e.preventDefault(); const t = [...document.querySelectorAll<HTMLInputElement>('.dp-bos')]; (t[t.indexOf(e.currentTarget) + 1] ?? document.querySelector<HTMLButtonElement>('.dp-bos-kaydet'))?.focus() }} /> : yaz(simdi)}
      {fark != null && bosYazi[c] == null && <small className={fark < 0 ? 'th-eksik' : fark > 0 ? 'th-fazla' : 'th-tam'}>{fark ? `${Math.abs(fark)} ${fark < 0 ? 'eksik' : 'fazla'}` : 'tam'}</small>}</>
  }
  const hucre = (ids: number[], bos?: 'gizle' | 'kutu') => <>
    {dolular.filter((c) => c !== 'DAM').map((c) => <td key={`d${c}`}>{yaz(topla(ids, 'dolu', (x) => x.tur === c))}</td>)}<td className="dp-top">{yaz(topla(ids, 'dolu', tup))}</td>
    {boslar.filter((c) => c !== 'DAM').map((c) => <td key={`b${c}`}>{bos === 'gizle' ? null : bos === 'kutu' ? bosKutu(c, girilir) : yaz(topla(ids, 'bos', (x) => x.boy === c))}</td>)}<td className="dp-top">{bos === 'gizle' ? null : yaz(topla(ids, 'bos', tup))}</td>
    <td>{yaz(topla(ids, 'dolu', (x) => !tup(x)))}</td><td>{bos === 'gizle' ? null : bos === 'kutu' ? bosKutu('DAM', girilir) : yaz(topla(ids, 'bos', (x) => !tup(x)))}</td>
  </>
  const bas = (ad: string, tikli: boolean, son = 'SAYIM') => <thead>
    <tr><th rowSpan={2} className="dp-ad">{tikli && <span className="dp-tik-bos" />}{ad}</th><th colSpan={dolular.length} className="dp-grup">DOLU</th><th colSpan={boslar.length} className="dp-grup">BOŞ</th><th colSpan={2} className="dp-grup">DAMACANA</th><th rowSpan={2} className="dp-sayim">{son}</th></tr>
    <tr>{dolular.filter((c) => c !== 'DAM').map((c) => <th key={`d${c}`}>{TUR_AD[c]}</th>)}<th className="dp-top">TOPLAM</th>{boslar.filter((c) => c !== 'DAM').map((c) => <th key={`b${c}`}>{BOY_AD[c]}</th>)}<th className="dp-top">TOPLAM</th><th>DOLU</th><th>BOŞ</th></tr>
  </thead>
  const gon = (id: number) => v?.gon.find((x) => x.depo_id === id), kontrol = (id: number) => (v?.kontrol ?? []).filter((x) => x.depo_id === id)
  const ac = (id: number, say: boolean) => { setSecili(id); setSayAcik(girilir && (say || !!oku(sayimTaslagi(id, gun)))) }
  const sayim = (d: Depo) => {
    const g = gon(d.id), s = g ? kontrolSonucu(kontrol(d.id)) : null, f = s ? [...s.dolu, ...s.toplam.map((x) => `toplam ${x}`)] : []
    return <td className="dp-sayim" onClick={(e) => e.stopPropagation()}><div>{!g ? <span className="ad-bekle">{v?.son[d.id] ? `Son sayım ${tarih(v.son[d.id])}` : 'Hiç sayılmadı'}</span> : !s ? <span>İlk sayım {saat(g.zaman)}</span> : f.length ? <span className="th-eksik">{f.join(' · ')}</span> : <span className="th-tam">✓ Tutuyor</span>}
      {(g || girilir) && <button className={`k-btn ${g ? 'beyaz' : 'mavi'}`} onClick={() => ac(d.id, !g)}>{g ? 'Aç' : 'Sayım Gir'}</button>}</div></td>
  }
  const isim = (d: Depo) => (d.tur === 'ana' ? `${d.ad} (araç dışı)` : d.ad)
  // Arızalı tüpler dolunun içindedir; adın altında ayrıca yazılır
  const arizali = (ids: number[]) => {
    const l2 = TURLER.map((c) => ({ c, n: l.reduce((t, x) => t + (ids.includes(x.depo) && x.tur === c ? x.arizali : 0), 0) })).filter((x) => x.n)
    return l2.length > 0 && <small className="dp-arizali">Dolunun içinde arızalı: {l2.map((x) => `${x.n} × ${TUR_AD[x.c]}`).join(', ')}</small>
  }
  // Plasiyer deposundaki arızalılar Merkez'e geçer; depo fişi olarak kaydolur
  const cek = async (d: Depo) => {
    const s = l.filter((x) => x.depo === d.id && x.arizali), n = s.reduce((t, x) => t + x.arizali, 0)
    if (bekle != null || !confirm(`${d.ad} deposundaki ${n} arızalı tüp Merkez'e çekilsin mi?\n\n${s.map((x) => `${x.arizali} × ${TUR_AD[x.tur] ?? x.tur}`).join('\n')}\n\n${d.ad} dolusu ${n} azalır, Merkez ${n} artar.`)) return
    setBekle(d.id); setCekMesaj(null)
    const { error } = await sb.rpc('arizali_merkeze_cek', { p_depo: d.id, p_adet: n })
    if (error) { hataKaydet(error); setCekMesaj({ hata: true, m: hataMetni(error) }) } else { await kaydedildi(); setCekMesaj({ hata: false, m: `✓ ${d.ad}: ${n} arızalı tüp Merkez'e çekildi` }) }
    setBekle(null)
  }
  const cekDugme = (d: Depo) => d.id !== MERKEZ_DEPO && gun === bugunIst() && l.some((x) => x.depo === d.id && x.arizali > 0)
    && <button className="k-btn turuncu dp-cek" disabled={bekle != null} onClick={() => void cek(d)}>Arızalıyı Merkeze Çek</button>
  const degis = async (d: Depo) => {
    const g = gon(d.id)
    if (bekle || !girilir) return
    if (g && !g.tikli && !confirm(`${d.ad} için elle yazdığınız adetler silinsin mi? Mevcut yeniden fişlere göre hesaplanır.`)) return
    setBekle(d.id); setTikHata('')
    const { error } = await sb.rpc('depo_tik', { p_depo: d.id, p_gun: gun, p_tik: !g })
    if (error) { hataKaydet(error); setTikHata(hataMetni(error)) } else await kaydedildi()
    setBekle(null)
  }
  const anaDurum = (d: Depo) => {
    const g = gon(d.id), s = g && !g.tikli ? kontrolSonucu(kontrol(d.id)) : null, f = s ? s.dolu : []
    if (!g && !v?.son[d.id]) return <td className="dp-sayim" onClick={(e) => e.stopPropagation()}><div><span className="ad-bekle">Açılış fişi yok</span><button className="k-btn beyaz" onClick={() => { location.hash = '#fis/acilis' }}>Aç</button></div></td>
    return <td className="dp-sayim" onClick={(e) => e.stopPropagation()}><div>{!g ? <span /> : f.length ? <span className="th-eksik">{f.join(' · ')}</span> : <span className="th-tam">✓ Kontrol edildi {saat(g.zaman)}</span>}
      {(g || girilir) && <button className="k-btn beyaz" onClick={() => ac(d.id, true)}>{girilir ? 'Düzelt' : 'Aç'}</button>}</div></td>
  }
  const tikli = ana.filter((d) => gon(d.id)).length
  const oynat = (n: number) => setGun(new Date(+new Date(gun) + n * 864e5).toISOString().slice(0, 10))
  const sd = depolar.find((d) => d.id === secili), arac = !!sd && sd.tur !== 'plasiyer'
  const kapatDugme = kapat && <button className="k-btn beyaz" onClick={() => { if (!Object.keys(bosYazi).length || confirm('Yazdığınız boşlar kaydedilmedi. Kapatılsın mı?')) kapat() }}>Kapat ✕</button>
  const Kap = bolum ? 'section' : 'main'
  return (
    <Kap className={bolum ? 'dp-gomulu' : 'klasik'} aria-label={bolum && (bolum === 'ana' ? 'Ana depo' : 'Plasiyer depoları')}>
      {!bolum && <><h1 className="k-baslik">Depolar</h1>
      <div className="th-arac">
        <button className="k-btn beyaz" onClick={() => oynat(-1)} aria-label="Önceki gün">‹</button>
        <input className="k-kutu" type="date" value={gun} max={bugunIst()} onChange={(e) => e.target.value && setGun(e.target.value)} aria-label="Tarih" />
        <button className="k-btn beyaz" disabled={gun >= bugunIst()} onClick={() => oynat(1)} aria-label="Sonraki gün">›</button>
        <button className="k-btn mavi" onClick={() => void yukle()}>Yenile</button>
      </div></>}
      <div className="th" style={{ padding: bolum ? 12 : '12px 16px 24px' }}>
        {hata ? <div className="k-mesaj hata">{hata}</div> : !v ? <p>Yükleniyor…</p> : <>
          {bolum !== 'diger' && <><div className="th-bas"><b>Ana Depodaki Depolar</b><span>{tikli} / {ana.length} kontrol edildi</span>{girilir && <span className="dp-ipucu">Doluları kontrol edip tikleyin, sayım olarak işlenir. Boşları toplam satırına toplu yazın.</span>}{kapatDugme}</div>
          {tikHata && <div className="k-mesaj hata" role="alert">{tikHata}</div>}
          <div className="th-kay"><table className="th-tablo dp-tablo">{bas('DEPO', true, 'KONTROL')}<tbody>
            {ana.map((d) => { const t = !!gon(d.id); return <tr key={d.id} className={t ? 'dp-tikli' : undefined} onClick={() => void degis(d)}>
              <td><label onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={t} disabled={bekle != null || !girilir} onChange={() => void degis(d)} aria-label={`${d.ad} kontrol edildi`} /><span>{isim(d)}</span></label>{arizali([d.id])}</td>{hucre([d.id], 'gizle')}{anaDurum(d)}</tr> })}
            <tr className="vurgu"><td>ANA DEPO TOPLAMI{arizali(anaIds)}</td>{hucre(anaIds, 'kutu')}<td className="dp-sayim"><div><span>{bosMesaj ? <span className="th-tam" role="status">{bosMesaj}</span> : `${tikli} / ${ana.length} kontrol edildi`}</span>{girilir && <button className="k-btn yesil dp-bos-kaydet" disabled={bekle != null || bosYanlis || !Object.keys(bosYazi).length} onClick={() => void bosKaydet()}>Boşu Kaydet</button>}</div></td></tr>
          </tbody></table></div></>}
          {bolum !== 'ana' && <><div className="th-bas"><b>{bolum ? 'Plasiyer Depoları' : 'Diğer Depolar'}</b>{kapatDugme}</div>
          {cekMesaj && <div className={`k-mesaj ${cekMesaj.hata ? 'hata' : 'tamam'}`} role="status">{cekMesaj.m}</div>}
          <div className="th-kay"><table className="th-tablo dp-tablo">{bas('DEPO', false)}<tbody>
            {diger.map((d) => <tr key={d.id}><td>{isim(d)}{arizali([d.id])}{cekDugme(d)}</td>{hucre([d.id])}{sayim(d)}</tr>)}
            <tr className="ara"><td>{bolum ? 'Plasiyer depoları toplamı' : 'Diğer depolar toplamı'}</td>{hucre(diger.map((d) => d.id))}<td /></tr>
            {!bolum && <tr className="vurgu"><td>BÜTÜN DEPOLAR (ana depo dahil)</td>{hucre(depolar.map((d) => d.id))}<td /></tr>}
          </tbody></table></div></>}
        </>}
      </div>
      {v && sd && (
        <div className="pencere-arka"><div className="pencere hesap-al" role="dialog" aria-label={sd.ad}>
          <div className="ho-ust"><div><h2>{isim(sd)}</h2><span>{tarih(gun)}</span></div>
            {girilir && <button onClick={() => setSayAcik((s) => !s)}>{sayAcik ? 'Tabloya Dön' : sd.ana_depo ? 'Adetleri Düzelt' : gon(sd.id) ? 'Sayımı Düzenle' : 'Sayımı Gir'}</button>}
            <button onClick={() => setSecili(null)} aria-label="Kapat">✕</button></div>
          {sd.tur === 'ana' && <p className="ho-bilgi">Buraya yalnız araçların ve TIR'ların dışında kalan tüpleri yazın; araçlardakiler kendi satırında sayılıyor.</p>}
          {sayAcik ? <DepoRapor key={`${sd.id}-${gun}`} depo={sd} kisi="" plasiyer={null} gun={gun} ana={arac} mevcutla={sd.ana_depo} gonderildi={() => { setSayAcik(false); void kaydedildi() }}
            beklenen={kontrol(sd.id).filter((x) => x.devir_gun).map((x) => ({ urun_id: x.urun_id, beklenen_dolu: x.olmali_dolu!, beklenen_bos: x.olmali_bos! }))} />
            : <DepoOklu satirlar={kontrol(sd.id)} standart={v.urunler.filter((u) => arac || !SECMELI.test(u.ad)).map((u) => ({ ...u, tup: true }))} geldi={!!gon(sd.id)} gun={gun} kisi="Sayılan" />}
          {gon(sd.id)?.islem_notu && <p className="ho-bilgi"><b>Sayım notu:</b> {gon(sd.id)!.islem_notu}</p>}
        </div></div>
      )}
    </Kap>
  )
}
