import { EmanetUyari, useEmanetler } from '../components/Emanet'
import { useEffect, useState } from 'react'
import { sb } from '../lib/supabase'
import { gonder } from '../lib/gonder'
import { depozitDagit, depozitMi, tupBoyu, tupCinsi } from '../lib/depozit'
import { sayiOku, tl } from '../lib/format'
import { AVANS_NOTU, yontemCoz } from '../lib/avans'
import { odemeDurumu } from '../lib/teslimKural'

export type OdemeSiparisi = { id: number; musteri_id: number; musteri: string; tutar: number; cari_verilir: boolean; odeme_durumu: string; odeme_yontemi: string | null; avans?: boolean }
type Yontem = 'nakit' | 'kart' | 'avans' | 'havale'
type Odeme = { yontem: Yontem; pos: string; vade: string; aciklama: string; tutar: number }
type Form = { yontem: Yontem | ''; pos: string; vade: string; aciklama: string; tutar: string }
type Tup = { id: number; ad: string; adet: number; fiyat: number; emanet: number; arizali: number }
type Depozit = { urun_id: number; ad: string; fiyat: number }
const YONTEM: Record<Yontem, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', avans: 'Avans (Kredi Kartı)', havale: 'Banka' } // avans, avans işaretli kredi kartıdır
const BELGE: Record<string, string> = { belgesiz: 'Belgesiz', yazarkasa: 'Yazar Kasa', irsaliye: 'İrsaliye', fatura: 'Fatura' }
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
const gunYaz = (g: string) => g.split('-').reverse().slice(0, 2).join('.')
const yuvarla = (n: number) => Math.round(n * 100) / 100
const YOL = {
  kapat: 'M6 6l12 12M18 6L6 18', sil: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', ekle: 'M12 5v14M5 12h14',
  duzenle: 'M12 5H5v14h14v-7M9 15l1-4 9-9 3 3-9 9z', tamam: 'M5 13l5 5L20 6',
}

// Müşterinin bu siparişten önceki borcu ve siparişle birlikte toplamı. Sipariş Al'da gizlenen müşteride hiç çizilmez.
export function BakiyeSatiri({ bakiye, tutar }: { bakiye: number; tutar: number }) {
  const eski = yuvarla(bakiye - tutar)
  return (
    <div className="m-bakiye-satir">
      <span>{eski < 0 ? 'Alacağı' : 'Eski borcu'}<b className={eski > 0 ? 'borc' : ''}>{tl(Math.abs(eski))}</b></span>
      <span>Bu siparişle toplam<b className={bakiye > 0 ? 'borc' : ''}>{bakiye < 0 ? `${tl(-bakiye)} alacaklı` : tl(bakiye)}</b></span>
    </div>
  )
}

// Plasiyerin teslim ekranı: ödemeler listeye eklenir (nakit + kart + banka), alttaki tik ile sipariş teslim edilir
export default function OdemeEkrani({ s, poslar, kapat, bitti }: { s: OdemeSiparisi; poslar: { id: number; ad: string }[]; kapat: () => void; bitti: (bekliyor: boolean) => void }) {
  const emanet = useEmanetler([s.musteri_id])[s.musteri_id]
  const onceOdendi = s.odeme_durumu === 'tahsil_edildi'
  const iadeCari = onceOdendi || s.odeme_durumu === 'cari' // merkez "Cari" seçtiyse iade elden verilmez, hesabına yazılır
  const [odemeler, setOdemeler] = useState<Odeme[]>([])
  const [secili, setSecili] = useState<number | null>(null)
  const [form, setForm] = useState<{ no: number | null; f: Form } | null>(null)
  const [avansSor, setAvansSor] = useState(!!s.avans && !onceOdendi && Number(s.tutar) > 0) // ekran açılınca not önce okunur
  const [formHata, setFormHata] = useState('')
  const [belge, setBelge] = useState('')
  const [tupler, setTupler] = useState<Tup[]>([])
  const [varolan, setVarolan] = useState<{ ad: string; adet: number }[]>([]) // siparişe merkezin yazdığı depozitolar
  const [depozitler, setDepozitler] = useState<Depozit[]>([])
  const [ek, setEk] = useState<Record<number, number>>({}) // plasiyerin eklediği depozito adedi
  const [acikTur, setAcikTur] = useState<Record<string, boolean>>({})
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [bakiye, setBakiye] = useState<number | null>(null)
  const [sinir, setSinir] = useState<number | null>(null) // plasiyerin alabileceği en fazla: borcu + bu sipariş
  const alinan = yuvarla(odemeler.reduce((t, o) => t + o.tutar, 0))
  const ekler = depozitler.filter((x) => ek[x.urun_id] > 0)
  const degisim = yuvarla(tupler.reduce((t, x) => t + x.arizali * x.fiyat, 0)) // arızalı birebir değişir, parası alınmaz
  const ekTutar = yuvarla(ekler.reduce((t, x) => t + x.fiyat * ek[x.urun_id], 0) - degisim), tutar = yuvarla(Number(s.tutar) + ekTutar)
  const kalan = yuvarla(tutar - alinan)
  const durum = odemeDurumu(tutar, alinan, s.cari_verilir, s.musteri, bakiye == null ? null : yuvarla(bakiye + ekTutar), sinir == null ? null : yuvarla(sinir + ekTutar))
  const pay = depozitDagit(tupler, [...varolan, ...ekler.map((x) => ({ ad: x.ad, adet: ek[x.urun_id] }))])
  const bosu = (x: Tup) => x.adet - (pay[x.id] ?? 0) - x.emanet - x.arizali
  // Bu siparişteki tüplere uyan depozitolar: aynı boy, varsa aynı cins (izomax, marin)
  const uygun = depozitler.filter((x) => tupler.some((t) => tupBoyu(t.ad) === tupBoyu(x.ad) && tupCinsi(x.ad) === (depozitler.some((y) => tupBoyu(y.ad) === tupBoyu(t.ad) && tupCinsi(y.ad) === tupCinsi(t.ad)) ? tupCinsi(t.ad) : '')))
  const yerVar = (x: Depozit) => { const b = tupBoyu(x.ad); return tupler.filter((t) => tupBoyu(t.ad) === b).reduce((t, y) => t + y.adet, 0) - varolan.filter((y) => tupBoyu(y.ad) === b).reduce((t, y) => t + y.adet, 0) - ekler.filter((y) => tupBoyu(y.ad) === b).reduce((t, y) => t + ek[y.urun_id], 0) }
  const turler = ([['tup', 'Tüp depozitosu ekle'], ['dam', 'Damacana depozitosu ekle']] as const).map(([k, ad]) => ({ k, ad, l: uygun.filter((x) => (tupBoyu(x.ad) === 'DAM') === (k === 'dam')) })).filter((x) => x.l.length)
  const turAc = (k: string, l: Depozit[]) => { setAcikTur((a) => ({ ...a, [k]: true })); if (l.length === 1 && !ek[l[0].urun_id] && yerVar(l[0]) > 0) setEk((e) => ({ ...e, [l[0].urun_id]: 1 })) }
  const yaz = (n: number) => String(yuvarla(n)).replace('.', ',')
  const bankaAd = (id: string) => poslar.find((p) => String(p.id) === id)?.ad ?? ''

  useEffect(() => {
    sb.rpc('plasiyer_bakiye', { p_musteri: s.musteri_id }).then(({ data, error }) => { if (!error && data != null) setBakiye(Number(data)) })
    sb.rpc('tahsil_siniri', { p_musteri: s.musteri_id, p_siparis: s.id }).then(({ data, error }) => { if (!error && data != null) setSinir(Number(data)) })
    sb.from('siparis').select('belge_tipi').eq('id', s.id).single().then(({ data }) => setBelge(data?.belge_tipi ?? 'belgesiz'))
    sb.from('siparis_satir').select('id, adet, birim_fiyat, urun:urun_id(ad, bos_doner)').eq('siparis_id', s.id).then(({ data }) => {
      const r = (data ?? []) as unknown as { id: number; adet: number; birim_fiyat: number; urun: { ad: string; bos_doner: boolean } | null }[]
      setTupler(r.filter((x) => x.urun?.bos_doner).map((x) => ({ id: x.id, ad: x.urun!.ad, adet: Number(x.adet), fiyat: Math.max(0, Number(x.birim_fiyat)), emanet: 0, arizali: 0 })))
      setVarolan(r.filter((x) => x.urun && !x.urun.bos_doner && depozitMi(x.urun.ad)).map((x) => ({ ad: x.urun!.ad, adet: Number(x.adet) })))
    })
    sb.rpc('musteri_fiyatlari', { p_musteri: s.musteri_id }).then(({ data }) => setDepozitler(((data ?? []) as { urun_id: number; ad: string; fiyat: number }[]).filter((x) => depozitMi(x.ad)).map((x) => ({ urun_id: x.urun_id, ad: x.ad, fiyat: Number(x.fiyat) }))))
  }, [s.id, s.musteri_id])

  const ekleAc = () => {
    setFormHata(''); setHata('')
    setForm({ no: null, f: { yontem: odemeler.length ? '' : ((s.odeme_yontemi as Yontem | null) ?? ''), pos: poslar.length === 1 ? String(poslar[0].id) : '', vade: bugun(), aciklama: '', tutar: kalan > 0 ? yaz(sinir == null ? kalan : Math.min(kalan, Math.max(0, yuvarla(sinir + ekTutar - alinan)))) : '' } })
  }
  const duzenleAc = () => { if (secili == null) return; const o = odemeler[secili]; setFormHata(''); setForm({ no: secili, f: { ...o, tutar: yaz(o.tutar) } }) }
  const formKaydet = () => {
    if (!form) return
    const { f, no } = form
    const tutar = sayiOku(f.tutar) ?? 0
    if (!f.yontem) return setFormHata('Ödeme yöntemi seçin.')
    if (f.yontem !== 'nakit' && !f.pos) return setFormHata('Hangi banka olduğunu seçin.')
    if (!(tutar > 0)) return setFormHata('Tutar yazın.')
    const o: Odeme = { yontem: f.yontem, pos: f.yontem === 'nakit' ? '' : f.pos, vade: f.vade || bugun(), aciklama: f.aciklama.trim(), tutar: yuvarla(tutar) }
    setOdemeler((l) => (no == null ? [...l, o] : l.map((x, i) => (i === no ? o : x))))
    setSecili(null); setForm(null); setHata('')
  }
  const sil = () => { if (secili == null) return; setOdemeler((l) => l.filter((_, i) => i !== secili)); setSecili(null) }

  const tupHatali = tupler.some((t) => bosu(t) < 0)
  const tamamla = async () => {
    setHata('')
    if (tupHatali) return setHata('Depozitli, emanet ve arızalı toplamı sipariş adedini geçemez.')
    let tur: 'para' | 'cari' | 'odendi' | 'nakit' = 'para'
    if (!odemeler.length) {
      if (onceOdendi && tutar >= 0) tur = 'odendi'
      else if (tutar <= 0) { // iade, satış kadar ya da daha fazla: alınacak para yok
        if (!confirm(tutar === 0 ? 'Alınacak para yok. Teslim onaylansın mı?' : iadeCari ? `Para verilmeyecek. ${tl(-tutar)} müşterinin hesabına yazılsın mı?` : `Müşteriye ${tl(-tutar)} NAKİT verdiniz mi?\n\nBu para akşam hesabınızdan düşülecek.`)) return
        tur = tutar === 0 ? 'odendi' : iadeCari ? 'cari' : 'nakit'
      }
      else if (!s.cari_verilir) return setHata('Bu müşteriye cari verilmez. Önce + ile ödeme ekleyin.')
      else if (confirm(`Ödeme eklenmedi. ${tl(tutar)} müşterinin borcuna (cari) yazılsın mı?`)) tur = 'cari'
      else return
    } else {
      if (durum.engel) return setHata(durum.engel)
      if (durum.uyari && !confirm(`DİKKAT: ${durum.uyari}\n\nTeslim onaylansın mı?`)) return
    }
    setBekle(true)
    const p_satirlar = tupler.map((x) => ({ satir_id: x.id, bos: bosu(x), depozitli: pay[x.id] ?? 0, emanet: x.emanet, arizali: x.arizali }))
    const ozet = `${s.musteri} · teslim · ${odemeler.length ? odemeler.map((o) => `${tl(o.tutar)} ${YONTEM[o.yontem]}`).join(' + ') : `${tl(Math.abs(tutar))} ${tutar < 0 ? (iadeCari ? 'depozito iadesi (hesabına)' : 'depozito iadesi (nakit verildi)') : tur === 'cari' ? 'cari' : 'önceden ödendi'}`}`
    const r = await gonder('teslim', { siparis_id: s.id, satirlar: p_satirlar, ...(ekler.length ? { depozito: ekler.map((x) => ({ urun_id: x.urun_id, adet: ek[x.urun_id] })) } : {}), ...(tur === 'para' ? { odemeler: odemeler.map((o) => ({ ...yontemCoz(o.yontem), tutar: o.tutar, pos_id: o.pos, aciklama: o.aciklama, vade: o.vade !== bugun() ? o.vade : '' })) } : { yontem: tur, ...(tutar < 0 ? { iade: true } : {}) }) }, ozet)
    setBekle(false)
    if (r.durum === 'hata') setHata(r.hata); else bitti(r.durum === 'bekliyor')
  }
  const cik = () => { if (!odemeler.length || confirm('Eklenen ödemeler kaydedilmeden çıkılsın mı?')) kapat() }
  const tus = (yol: keyof typeof YOL, ad: string, calis: () => void, kapali = false, sinif = '') => (
    <button className={sinif} disabled={kapali || bekle} onClick={calis}><span><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={YOL[yol]} /></svg></span>{ad}</button>
  )
  const fYaz = (a: Partial<Form>) => { setFormHata(''); setForm((x) => x && { ...x, f: { ...x.f, ...a } }) }

  return (
    <div className="m-odeme" role="dialog" aria-label="Ödeme ve teslim">
      <header><b>{s.musteri}</b><span>Sipariş Tutarı: {tl(tutar)}</span></header>
      <div className="m-odeme-bilgi"><span>{BELGE[belge] ?? belge}</span><span className={s.cari_verilir ? 'verilir' : 'verilmez'}>{s.cari_verilir ? 'Cari Verilir' : 'Cari Verilmez'}</span></div>
      {emanet && <div style={{ padding: '8px 12px 0' }}><EmanetUyari l={emanet} ad={s.musteri} mobil /></div>}
      {bakiye != null && <BakiyeSatiri bakiye={yuvarla(bakiye + ekTutar)} tutar={tutar} />}
      {sinir != null && <div className="m-bakiye-satir" style={{ gridTemplateColumns: '1fr', marginTop: 6 }}><span>En fazla alınabilir<b>{tl(Math.max(0, yuvarla(sinir + ekTutar)))}</b></span></div>}
      <table className="m-odeme-tablo">
        <thead><tr><th>Ödeme</th><th>Banka</th><th>Vade</th><th>Açıklama</th><th>Tutar</th></tr></thead>
        <tbody>
          {odemeler.map((o, i) => (
            <tr key={i} className={secili === i ? 'secili' : ''} aria-selected={secili === i} onClick={() => setSecili(secili === i ? null : i)}>
              <td>{o.yontem === 'avans' ? 'Avans' : YONTEM[o.yontem]}</td><td>{bankaAd(o.pos).replace(/ bankası$/i, '').replace(/ BANKASI$/, '')}</td><td>{gunYaz(o.vade)}</td><td>{o.aciklama}</td><td>{tl(o.tutar)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={5}>{odemeler.length > 0 && kalan !== 0 && <em>{kalan > 0 ? `Kalan: ${tl(kalan)}` : `Fazla: ${tl(-kalan)}`}</em>}Toplam Tutar: {tl(alinan)}</td></tr></tfoot>
      </table>
      <div className="m-odeme-govde">
        {s.avans && !onceOdendi && tutar > 0 && <div className="m-uyari m-dikkat" role="alert">⚠ {AVANS_NOTU}</div>}
        {onceOdendi && !odemeler.length && <div className="m-uyari yesil">Bu sipariş önceden ödenmiş. Teslim için alttaki tike basın.</div>}
        {!onceOdendi && !odemeler.length && tutar <= 0 && <div className={`m-uyari ${tutar < 0 && !iadeCari ? 'm-dikkat' : 'yesil'}`}>{tutar === 0 ? 'Alınacak para yok.' : iadeCari ? `Para verilmeyecek, ${tl(-tutar)} müşterinin hesabına yazılacak.` : `Müşteriye ${tl(-tutar)} NAKİT verin. Bu para akşam hesabınızdan düşülür.`} Teslim için alttaki tike basın.</div>}
        {!onceOdendi && !odemeler.length && tutar > 0 && <p className="m-bos">Alttaki <b>+</b> ile ödeme ekleyin.{s.cari_verilir ? ' Cariye yazılacaksa doğrudan tike basın.' : ''}</p>}
        {odemeler.length > 0 && durum.engel && !hata && <div className="m-uyari kirmizi">{durum.engel}</div>}
        {odemeler.length > 0 && durum.uyari && <div className="m-uyari m-dikkat" role="alert">⚠ {durum.uyari}</div>}
        {odemeler.length > 0 && secili == null && <small style={{ textAlign: 'center', color: '#5B6472' }}>Silmek ya da düzeltmek için ödemeye dokunun.</small>}
        {hata && <div className="m-uyari kirmizi">{hata}</div>}
        {turler.length > 0 && (onceOdendi ? <small style={{ color: '#5B6472' }}>Önceden ödenmiş siparişe depozitoyu merkez ekler.</small> : <div className="m-depozit">
          {turler.map(({ k, ad, l }) => acikTur[k] ? l.map((x) => {
            const n = ek[x.urun_id] ?? 0, yaz = (v: number) => {
              setEk((e) => ({ ...e, [x.urun_id]: v }))
              if (!v && l.every((y) => y.urun_id === x.urun_id || !ek[y.urun_id])) setAcikTur((a) => ({ ...a, [k]: false })) // hepsi 0: satır yeniden "ekle" düğmesi olur
            }
            return <div key={x.urun_id} className="m-depozit-satir"><span><b>{x.ad}</b><small>{tl(x.fiyat)}{n > 1 && ` × ${n} = ${tl(x.fiyat * n)}`}</small></span>
              <button disabled={!n || bekle} aria-label={`${x.ad} azalt`} onClick={() => yaz(n - 1)}>−</button><b className="adet">{n}</b><button disabled={yerVar(x) <= 0 || bekle} aria-label={`${x.ad} artır`} onClick={() => yaz(n + 1)}>+</button></div>
          }) : <button key={k} className="m-depozit-ekle" disabled={bekle || l.every((x) => yerVar(x) <= 0)} onClick={() => turAc(k, l)}>+ {ad}</button>)}
        </div>)}
        {tupler.length > 0 && (
          <div className="m-odeme-tup">
            <b>Müşteri boş durumu nedir?</b>
            <div className="m-bos-not">Boşu varsa bu ekranı dikkate almayın.</div>
            <div className="m-bos-satir bas"><span /><small>Emanet kaldı</small><small>Arızalı değişim</small></div>
            {tupler.map((x) => {
              const bos = bosu(x), depozitli = pay[x.id] ?? 0
              const yaz = (k: 'emanet' | 'arizali', v: number) => { setHata(''); setTupler((l) => l.map((y) => (y.id === x.id ? { ...y, [k]: v } : y))) }
              return <div key={x.id} className="m-bos-satir">
                <span>{x.adet} × {x.ad}{depozitli > 0 && <small> ({depozitli} depozitli)</small>}</span>
                {([['emanet', 'Emanet kaldı'], ['arizali', 'Arızalı değişim']] as const).map(([k, ad]) => <div key={k} className={x[k] ? 'dolu' : ''}>
                  <button disabled={!x[k] || bekle} aria-label={`${x.ad} ${ad} azalt`} onClick={() => yaz(k, x[k] - 1)}>−</button><b>{x[k]}</b><button disabled={bos <= 0 || bekle} aria-label={`${x.ad} ${ad} artır`} onClick={() => yaz(k, x[k] + 1)}>+</button>
                </div>)}
                {bos < 0 && <small className="fazla">Depozitli, emanet ve arızalı toplamı {x.adet} adedi geçemez.</small>}
              </div>
            })}
            {degisim > 0 && <div className="m-uyari yesil">Arızalı değişim ücretsiz: {tl(degisim)} düşüldü.{onceOdendi ? ' Önceden ödenen para müşterinin hesabında alacak kalır.' : ''}</div>}
          </div>
        )}
      </div>
      <nav className="m-odeme-alt">
        {tus('kapat', 'Kapat', cik)}{tus('sil', 'Sil', sil, secili == null)}{tus('ekle', 'Ekle', ekleAc)}{tus('duzenle', 'Düzenle', duzenleAc, secili == null)}{tus('tamam', bekle ? 'Bekleyin' : 'Teslim', tamamla, false, 'tamam')}
      </nav>

      {avansSor && (
        <div className="m-odeme-perde">
          <div className="m-odeme-form" role="alertdialog" aria-label="Avans uyarısı">
            <h2>⚠ DİKKAT</h2>
            <p className="m-avans-yazi">Bu müşteri <b>FATURA</b> ister!</p>
            <p className="m-avans-yazi">Kartsa: <b>AVANS</b> olarak çekin</p>
            <p className="m-avans-yazi">Nakitse: <b>CARİ FİŞİ</b> yazın</p>
            <div><button type="button" onClick={() => setAvansSor(false)}>Anladım</button></div>
          </div>
        </div>
      )}

      {form && (
        <div className="m-odeme-perde">
          <form className="m-odeme-form" onSubmit={(e) => { e.preventDefault(); formKaydet() }}>
            <h2>{form.no == null ? 'Ödeme Ekle' : 'Ödeme Düzenle'}</h2>
            <select aria-label="Ödeme yöntemi" value={form.f.yontem} onChange={(e) => fYaz({ yontem: e.target.value as Yontem | '' })}><option value="">Ödeme Yöntemi Seçin</option>{Object.entries(YONTEM).filter(([k]) => k !== (s.avans ? 'kart' : 'avans')).map(([k, v]) => <option key={k} value={k}>{s.avans && k === 'nakit' ? 'Nakit (cari fişi yazın)' : v}</option>)}</select>
            <select aria-label="Banka" disabled={!form.f.yontem || form.f.yontem === 'nakit'} value={form.f.yontem === 'nakit' ? '' : form.f.pos} onChange={(e) => fYaz({ pos: e.target.value })}><option value="">{form.f.yontem === 'nakit' ? 'Nakitte banka seçilmez' : 'Banka Seçin'}</option>{poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select>
            <input type="date" aria-label="Vade" value={form.f.vade} onChange={(e) => fYaz({ vade: e.target.value })} />
            <input aria-label="Açıklama" placeholder="Açıklama" value={form.f.aciklama} onChange={(e) => fYaz({ aciklama: e.target.value })} />
            <input aria-label="Tutar" placeholder="Tutar" inputMode="decimal" value={form.f.tutar} onFocus={(e) => e.target.select()} onChange={(e) => fYaz({ tutar: e.target.value })} />
            {formHata && <div className="m-uyari kirmizi">{formHata}</div>}
            <div><button type="submit">{form.no == null ? 'Ekle' : 'Kaydet'}</button><button type="button" onClick={() => setForm(null)}>İptal</button></div>
          </form>
        </div>
      )}
    </div>
  )
}
