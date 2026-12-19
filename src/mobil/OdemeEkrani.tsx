import { useEffect, useState } from 'react'
import { sb } from '../lib/supabase'
import { gonder } from '../lib/gonder'
import { sayiOku, tl } from '../lib/format'
import { odemeDurumu } from '../lib/teslimKural'

export type OdemeSiparisi = { id: number; musteri_id: number; musteri: string; tutar: number; cari_verilir: boolean; odeme_durumu: string; odeme_yontemi: string | null }
type Yontem = 'nakit' | 'kart' | 'havale'
type Odeme = { yontem: Yontem; pos: string; vade: string; aciklama: string; tutar: number }
type Form = { yontem: Yontem | ''; pos: string; vade: string; aciklama: string; tutar: string }
type Tup = { id: number; ad: string; adet: number; depozitli: number; emanet: number; arizali: number }
const YONTEM: Record<Yontem, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', havale: 'Banka' }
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
  const onceOdendi = s.odeme_durumu === 'tahsil_edildi'
  const [odemeler, setOdemeler] = useState<Odeme[]>([])
  const [secili, setSecili] = useState<number | null>(null)
  const [form, setForm] = useState<{ no: number | null; f: Form } | null>(null)
  const [formHata, setFormHata] = useState('')
  const [belge, setBelge] = useState('')
  const [tupler, setTupler] = useState<Tup[]>([])
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [bakiye, setBakiye] = useState<number | null>(null)
  const alinan = yuvarla(odemeler.reduce((t, o) => t + o.tutar, 0))
  const kalan = yuvarla(Number(s.tutar) - alinan)
  const durum = odemeDurumu(Number(s.tutar), alinan, s.cari_verilir, s.musteri, bakiye)
  const yaz = (n: number) => String(yuvarla(n)).replace('.', ',')
  const bankaAd = (id: string) => poslar.find((p) => String(p.id) === id)?.ad ?? ''

  useEffect(() => {
    sb.rpc('plasiyer_bakiye', { p_musteri: s.musteri_id }).then(({ data, error }) => { if (!error && data != null) setBakiye(Number(data)) })
    sb.from('siparis').select('belge_tipi').eq('id', s.id).single().then(({ data }) => setBelge(data?.belge_tipi ?? 'belgesiz'))
    sb.from('siparis_satir').select('id, adet, urun:urun_id(ad, bos_doner)').eq('siparis_id', s.id).then(({ data }) => {
      const r = (data ?? []) as unknown as { id: number; adet: number; urun: { ad: string; bos_doner: boolean } | null }[]
      setTupler(r.filter((x) => x.urun?.bos_doner).map((x) => ({ id: x.id, ad: x.urun!.ad, adet: Number(x.adet), depozitli: 0, emanet: 0, arizali: 0 })))
    })
  }, [s.id, s.musteri_id])

  const ekleAc = () => {
    setFormHata(''); setHata('')
    setForm({ no: null, f: { yontem: odemeler.length ? '' : ((s.odeme_yontemi as Yontem | null) ?? ''), pos: poslar.length === 1 ? String(poslar[0].id) : '', vade: bugun(), aciklama: '', tutar: kalan > 0 ? yaz(kalan) : '' } })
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

  const tupHatali = tupler.some((t) => t.adet - t.depozitli - t.emanet - t.arizali < 0)
  const tamamla = async () => {
    setHata('')
    if (tupHatali) return setHata('Depozitli, emanet ve arızalı toplamı sipariş adedini geçemez.')
    let tur: 'para' | 'cari' | 'odendi' = 'para'
    if (!odemeler.length) {
      if (onceOdendi) tur = 'odendi'
      else if (!s.cari_verilir) return setHata('Bu müşteriye cari verilmez. Önce + ile ödeme ekleyin.')
      else if (confirm(`Ödeme eklenmedi. ${tl(s.tutar)} müşterinin borcuna (cari) yazılsın mı?`)) tur = 'cari'
      else return
    } else {
      if (durum.engel) return setHata(durum.engel)
      if (durum.uyari && !confirm(`DİKKAT: ${durum.uyari}\n\nTeslim onaylansın mı?`)) return
    }
    setBekle(true)
    const p_satirlar = tupler.map((x) => ({ satir_id: x.id, bos: x.adet - x.depozitli - x.emanet - x.arizali, depozitli: x.depozitli, emanet: x.emanet, arizali: x.arizali }))
    const ozet = `${s.musteri} · teslim · ${odemeler.length ? odemeler.map((o) => `${tl(o.tutar)} ${YONTEM[o.yontem]}`).join(' + ') : `${tl(s.tutar)} ${tur === 'cari' ? 'cari' : 'önceden ödendi'}`}`
    const r = await gonder('teslim', { siparis_id: s.id, satirlar: p_satirlar, ...(tur === 'para' ? { odemeler: odemeler.map((o) => ({ yontem: o.yontem, tutar: o.tutar, pos_id: o.pos, aciklama: o.aciklama, vade: o.vade !== bugun() ? o.vade : '' })) } : { yontem: tur }) }, ozet)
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
      <header><b>{s.musteri}</b><span>Sipariş Tutarı: {tl(s.tutar)}</span></header>
      <div className="m-odeme-bilgi"><span>{BELGE[belge] ?? belge}</span><span className={s.cari_verilir ? 'verilir' : 'verilmez'}>{s.cari_verilir ? 'Cari Verilir' : 'Cari Verilmez'}</span></div>
      {bakiye != null && <BakiyeSatiri bakiye={bakiye} tutar={Number(s.tutar)} />}
      <table className="m-odeme-tablo">
        <thead><tr><th>Ödeme</th><th>Banka</th><th>Vade</th><th>Açıklama</th><th>Tutar</th></tr></thead>
        <tbody>
          {odemeler.map((o, i) => (
            <tr key={i} className={secili === i ? 'secili' : ''} aria-selected={secili === i} onClick={() => setSecili(secili === i ? null : i)}>
              <td>{YONTEM[o.yontem]}</td><td>{bankaAd(o.pos).replace(/ bankası$/i, '').replace(/ BANKASI$/, '')}</td><td>{gunYaz(o.vade)}</td><td>{o.aciklama}</td><td>{tl(o.tutar)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={5}>{odemeler.length > 0 && kalan !== 0 && <em>{kalan > 0 ? `Kalan: ${tl(kalan)}` : `Fazla: ${tl(-kalan)}`}</em>}Toplam Tutar: {tl(alinan)}</td></tr></tfoot>
      </table>
      <div className="m-odeme-govde">
        {onceOdendi && !odemeler.length && <div className="m-uyari yesil">Bu sipariş önceden ödenmiş. Teslim için alttaki tike basın.</div>}
        {!onceOdendi && !odemeler.length && <p className="m-bos">Alttaki <b>+</b> ile ödeme ekleyin.{s.cari_verilir ? ' Cariye yazılacaksa doğrudan tike basın.' : ''}</p>}
        {odemeler.length > 0 && durum.engel && !hata && <div className="m-uyari kirmizi">{durum.engel}</div>}
        {odemeler.length > 0 && durum.uyari && <div className="m-uyari m-dikkat" role="alert">⚠ {durum.uyari}</div>}
        {odemeler.length > 0 && secili == null && <small style={{ textAlign: 'center', color: '#5B6472' }}>Silmek ya da düzeltmek için ödemeye dokunun.</small>}
        {hata && <div className="m-uyari kirmizi">{hata}</div>}
        {tupler.length > 0 && (
          <div className="m-odeme-tup">
            <b>Müşteriden ne alındı?</b>
            <table>
              <thead><tr><th>Ürün</th><th>Boş</th><th>Depozitli</th><th>Emanet</th><th>Arızalı</th></tr></thead>
              <tbody>{tupler.map((x, i) => {
                const bos = x.adet - x.depozitli - x.emanet - x.arizali
                return <tr key={x.id}><td>{x.adet} × {x.ad}</td><td><b style={{ color: bos < 0 ? '#B91C1C' : undefined }}>{bos}</b></td>
                  {(['depozitli', 'emanet', 'arizali'] as const).map((k) => <td key={k}><input inputMode="numeric" aria-label={`${x.ad} ${k}`} value={x[k] || ''} placeholder="0" onChange={(e) => { const v = Math.max(0, parseInt(e.target.value) || 0); setTupler((l) => l.map((y, j) => (j === i ? { ...y, [k]: v } : y))) }} /></td>)}</tr>
              })}</tbody>
            </table>
            <small>Hepsi boş alındıysa dokunmayın.</small>
          </div>
        )}
      </div>
      <nav className="m-odeme-alt">
        {tus('kapat', 'Kapat', cik)}{tus('sil', 'Sil', sil, secili == null)}{tus('ekle', 'Ekle', ekleAc)}{tus('duzenle', 'Düzenle', duzenleAc, secili == null)}{tus('tamam', bekle ? 'Bekleyin' : 'Teslim', tamamla, false, 'tamam')}
      </nav>

      {form && (
        <div className="m-odeme-perde">
          <form className="m-odeme-form" onSubmit={(e) => { e.preventDefault(); formKaydet() }}>
            <h2>{form.no == null ? 'Ödeme Ekle' : 'Ödeme Düzenle'}</h2>
            <select aria-label="Ödeme yöntemi" value={form.f.yontem} onChange={(e) => fYaz({ yontem: e.target.value as Yontem | '' })}><option value="">Ödeme Yöntemi Seçin</option>{Object.entries(YONTEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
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
