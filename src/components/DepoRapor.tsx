import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tarih, tl } from '../lib/format'
import { tupSira } from '../lib/tup'
import { hesapla } from '../lib/hesapla'
import { bugunIst, kuyruk, kuyrugaEkle, kuyrukGonder, kuyruktanAl, oku, sayimTaslagi, sil, yaz } from '../lib/depoKuyruk'
import './depoRapor.css'

// DEPO (Plasiyer Hesap) uygulamasının gün sonu sayım ekranı. Telefonda girilenler saklanır, ertesi gün de dolu gelir; ofiste seçilen günün raporu açılır.
type Urun = { id: number; ad: string; bos: boolean; ortak: number | null } // ortak: boşu bu ürünle toplanıp karşılaştırılır (12 KG uzun → şişman)
type Tur = 'dolu' | 'bos'
type Gonderim = { gun: string; zaman: string; revizyon: number; islem_notu: string | null; islem_var: boolean | null }
type Sayilan = { gun: string; urun_id: number; dolu: number; bos: number; dolu_sayildi: boolean; bos_sayildi: boolean }
type Taslak = { dolu: Record<number, string>; bos: Record<number, string>; kapaliDolu: number[]; kapaliBos: number[]; not: string; zaman: number }
type Beklenen = { urun_id: number; beklenen_dolu: number; beklenen_bos: number }

const EK_GRUPLAR = ['BOZDOĞAN MADRAN SU', 'KIZILAY MADEN SUYU', 'DEDANTÖR+HORTUM']
export const HER_AKSAM = /PET SU|BARDAK SU|SODA/ // boşu olmayanlardan her akşam sayılanlar; diğerleri Ürünler'den eklenir
export const SECMELI = /SANAYİ|PROPAN|İZOMAX/ // listede yok, Ürünler'den eklenir
const saatli = (z: string) => new Date(z).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })
const gecerliSayi = (v: string | undefined) => { const n = hesapla(v ?? ''); return n != null && n >= 0 ? n : null }

export default function DepoRapor({ depo, kisi, plasiyer, gun: secilenGun, beklenen, gonderildi, ana, mevcutla, kilitli, kasaGizli }: {
  kasaGizli?: boolean // depocu: başkasının nakit ve kart toplamı görünmez
  kilitli?: boolean // plasiyer: gönderdiği sayımı hesabı alınana kadar düzeltebilir
  depo: { id: number; ad: string }; kisi: string; plasiyer: number | null; gun?: string; beklenen?: Beklenen[]; gonderildi?: () => void
  mevcutla?: boolean // yalnız ana depo unsurları: kutular programdaki mevcutla dolu açılır
  ana?: boolean // ana depo ve araçları: bütün tüpler açık, sular kapalı; boş bırakılan kutu 0 sayılır
}) {
  const telefon = !secilenGun
  const gunu = () => secilenGun ?? bugunIst()
  const [uid, setUid] = useState('')
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [t, setT] = useState<Taslak | null>(null)
  const [son, setSon] = useState('Gönderim durumu kontrol ediliyor…')
  const [durum, setDurum] = useState<[string, boolean] | null>(null)
  const [bekle, setBekle] = useState(false)
  const [notAcik, setNotAcik] = useState(false)
  const [soruHata, setSoruHata] = useState('')
  const [yanlis, setYanlis] = useState('')
  const [secim, setSecim] = useState<{ dolu: Set<number>; bos: Set<number> } | null>(null)
  const [gecmisAcik, setGecmisAcik] = useState(false)
  const [, tazele] = useState(0)
  const soru = useRef<HTMLDialogElement>(null), urunPen = useRef<HTMLDialogElement>(null), gecmisPen = useRef<HTMLDialogElement>(null)
  const bekRef = useRef(beklenen); bekRef.current = beklenen
  const gecerli = (v: string) => (ana && !v.trim() ? 0 : gecerliSayi(v))
  const taslakAd = telefon ? `depoTaslak:${uid}:${depo.id}` : sayimTaslagi(depo.id, secilenGun)
  const [gitti, setGitti] = useState(false)
  const [duzelt, setDuzelt] = useState(false)
  const [hesapVerildi, setHesapVerildi] = useState(false)
  const [taslakta, setTaslakta] = useState(false) // ofiste gönderilmemiş taslak açıldı
  const [surum, setSurum] = useState(0)

  const sonDurum = useCallback((g: Gonderim | null) => { setGitti(!!g); setSon(g ? `Son gönderim · ${saatli(g.zaman)}` : telefon ? 'Bugün henüz gönderilmedi.' : 'Bu gün için gönderilmedi.') }, [telefon])

  useEffect(() => {
    let iptal = false
    ;(async () => {
      const gun = secilenGun ?? bugunIst()
      const [u, me, g, s] = await Promise.all([
        sb.from('urun').select('id, ad, sira, bos_doner, bos_urun_id, grup:urun_grubu(ad, sira)').eq('aktif', true),
        sb.auth.getSession(),
        sb.from('depo_sayim_gonderim').select('gun, zaman, revizyon, islem_notu, islem_var').eq('depo_id', depo.id).eq('gun', gun).maybeSingle(),
        sb.from('depo_sayim').select('gun, urun_id, dolu, bos, dolu_sayildi, bos_sayildi').eq('depo_id', depo.id).eq('gun', gun),
      ])
      if (iptal) return
      if (u.error) { hataKaydet(u.error); setDurum([hataMetni(u.error), true]); return }
      const ham = u.data as unknown as { id: number; ad: string; sira: number; bos_doner: boolean; bos_urun_id: number | null; grup: { ad: string; sira: number } | null }[]
      const sayilan = (s.data ?? []) as Sayilan[]
      const yer = (x: (typeof ham)[0]) => (x.bos_doner ? tupSira(x.ad) : 100 + EK_GRUPLAR.indexOf(x.grup?.ad ?? ''))
      const l = ham.filter((x) => x.bos_doner || EK_GRUPLAR.includes(x.grup?.ad ?? '')).sort((a, b) => yer(a) - yer(b) || a.sira - b.sira)
        .map((x) => ({ id: x.id, ad: x.ad, bos: x.bos_doner, ortak: x.bos_urun_id }))
      const id = me.data.session?.user.id ?? ''
      const gon = g.data as Gonderim | null
      const kapali = l.filter((x) => (ana ? !x.bos : x.bos ? SECMELI.test(x.ad) : !HER_AKSAM.test(x.ad))).map((x) => x.id)
      let tas = oku<Taslak>(telefon ? `depoTaslak:${id}:${depo.id}` : sayimTaslagi(depo.id, gun))
      let taslaktan = !telefon && !!tas
      if (gon && sayilan.length && (!tas || +new Date(gon.zaman) > tas.zaman)) {
        taslaktan = false
        const dolu = sayilan.filter((x) => x.dolu_sayildi), bos = sayilan.filter((x) => x.bos_sayildi)
        tas = {
          dolu: Object.fromEntries(dolu.map((x) => [x.urun_id, String(x.dolu)])), bos: Object.fromEntries(bos.map((x) => [x.urun_id, String(x.bos)])),
          kapaliDolu: l.filter((x) => !dolu.some((y) => y.urun_id === x.id)).map((x) => x.id), kapaliBos: l.filter((x) => !bos.some((y) => y.urun_id === x.id)).map((x) => x.id),
          not: gon.islem_notu ?? '', zaman: +new Date(gon.zaman),
        }
      }
      setTaslakta(taslaktan); setUid(id); setUrunler(l); setT(tas ?? { // ana depo düzeltmesi programdaki mevcutla dolu açılır, yalnız yanlış olan değiştirilir
        dolu: mevcutla ? Object.fromEntries((bekRef.current ?? []).map((x) => [x.urun_id, String(Math.max(0, x.beklenen_dolu))])) : {}, bos: mevcutla ? Object.fromEntries((bekRef.current ?? []).map((x) => [x.urun_id, String(Math.max(0, x.beklenen_bos))])) : {}, kapaliDolu: kapali, kapaliBos: kapali, not: '', zaman: 0 })
      if (g.error) setSon(`Gönderim durumu alınamadı. ${hataMetni(g.error)}`); else sonDurum(gon)
    })()
    return () => { iptal = true }
  }, [depo.id, secilenGun, telefon, sonDurum, surum, ana, mevcutla])

  useEffect(() => {
    if (!kilitli || !plasiyer || !gitti) return
    sb.from('hesap_teslim').select('id').eq('plasiyer_id', plasiyer).eq('gun', secilenGun ?? bugunIst()).limit(1).then(({ data }) => setHesapVerildi(!!data?.length))
  }, [kilitli, plasiyer, gitti, secilenGun])

  // Bekleyen rapor arkadan gittiğinde ekran tazelenir
  useEffect(() => {
    const f = () => {
      tazele((x) => x + 1)
      sb.from('depo_sayim_gonderim').select('gun, zaman, revizyon, islem_notu, islem_var').eq('depo_id', depo.id).eq('gun', secilenGun ?? bugunIst()).maybeSingle().then(({ data, error }) => { if (!error) sonDurum(data as Gonderim | null) })
    }
    addEventListener('depo-kuyruk', f); return () => removeEventListener('depo-kuyruk', f)
  }, [depo.id, secilenGun, sonDurum])

  const sakla = (a: Partial<Taslak>) => setT((e) => { const y = { ...e!, ...a, zaman: Date.now() }; if (!telefon || uid) yaz(taslakAd, y); return y })
  if (!t) return <div className="ds"><div className="ds-kart"><p>{durum?.[0] ?? 'Yükleniyor…'}</p></div></div>

  const gorunen = (k: Tur) => urunler.filter((u) => (k === 'dolu' ? !t.kapaliDolu.includes(u.id) : !mevcutla && u.bos && !t.kapaliBos.includes(u.id)))
  const deger = (k: Tur, id: number) => t[k][id] ?? (k === 'bos' && !ana ? '0' : '')
  const bekleyen = uid ? kuyruk(uid).filter((r) => r.depo_id === depo.id) : []
  const reddedilen = bekleyen.filter((r) => r.hata)

  const sor = () => {
    for (const k of ['dolu', 'bos'] as const) for (const u of gorunen(k)) if (gecerli(deger(k, u.id)) == null) {
      setYanlis(`${k}-${u.id}`); setDurum([`${u.ad}${k === 'bos' ? ' (Boş)' : ''}: adet girin; ürün yoksa 0 yazın.`, true])
      document.getElementById(`ds-${k}-${u.id}`)?.focus(); return
    }
    if (!gorunen('dolu').length && !gorunen('bos').length) { setDurum(['En az bir ürün seçin.', true]); return }
    setYanlis(''); setNotAcik(false); setSoruHata(''); soru.current?.showModal()
  }
  const gonder = async (islem: boolean) => {
    const notu = islem ? t.not.trim() : null
    if (islem && !notu) { setSoruHata('Yaptığınız işlemi açıklayan bir not girin.'); return }
    const no = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const dolu = gorunen('dolu'), bos = gorunen('bos')
    const satirlar = urunler.filter((u) => dolu.includes(u) || bos.includes(u)).map((u) => ({
      urun_id: u.id, ...(dolu.includes(u) ? { dolu: gecerli(deger('dolu', u.id))! } : {}), ...(bos.includes(u) ? { bos: gecerli(deger('bos', u.id))! } : {}),
    }))
    setBekle(true); sakla(islem ? {} : { not: '' })
    kuyrugaEkle(uid, { gun: gunu(), depo_id: depo.id, islem_var: islem, islem_notu: notu, satirlar, no }) // önce telefona yazılır
    try {
      const r = await kuyrukGonder(uid)
      const red = kuyruk(uid).find((x) => x.no === no)?.hata
      if (red) { kuyruktanAl(uid, no); setSoruHata(red); return }
      soru.current?.close()
      if (r.giden.includes(no)) { if (!telefon) { sil(taslakAd); setTaslakta(false) } setDuzelt(false); setDurum([r.giden.length > 1 ? `Rapor gönderildi. Bekleyen ${r.giden.length - 1} rapor da gönderildi.` : 'Rapor gönderildi.', false]); gonderildi?.() }
      else setDurum([`Gönderilemedi. Rapor kaydedildi; bağlantı olunca otomatik gönderilecek. ${r.hata ?? ''}`, true])
    } finally { setBekle(false) }
  }
  const yeniden = async () => {
    setBekle(true)
    const r = await kuyrukGonder(uid, true)
    setBekle(false)
    setDurum(r.giden.length ? ['Rapor gönderildi.', false] : [`Gönderilemedi: ${r.hata ?? kuyruk(uid).find((x) => x.hata)?.hata ?? ''}`, true])
    if (r.giden.length) gonderildi?.()
  }
  const urunlerAc = () => { setSecim({ dolu: new Set(gorunen('dolu').map((u) => u.id)), bos: new Set(gorunen('bos').map((u) => u.id)) }); urunPen.current?.showModal() }
  const isaretle = (k: Tur, id: number) => setSecim((s) => { const y = new Set(s![k]); if (!y.delete(id)) y.add(id); return { ...s!, [k]: y } })
  const secimKaydet = () => {
    sakla({ kapaliDolu: urunler.filter((u) => !secim!.dolu.has(u.id)).map((u) => u.id), kapaliBos: urunler.filter((u) => !secim!.bos.has(u.id)).map((u) => u.id) })
    urunPen.current?.close()
  }

  // "12+5+9" yazılıp kutudan çıkınca ya da Enter'a basınca kutuda 26 kalır
  const toplaYaz = (k: Tur, id: number, v: string) => {
    if (!/[+-]/.test(v)) return
    const n = hesapla(v.replace(/[\s+-]+$/, ''))
    if (n != null) sakla({ [k]: { ...t[k], [id]: String(n) } })
  }
  // Dolu ve boş her yerde yan yana; Enter sıradaki kutuya geçer
  const sonraki = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    const l = [...(e.currentTarget.form?.querySelectorAll<HTMLInputElement>('.ds-ikili input') ?? [])], n = l[l.indexOf(e.currentTarget) + 1]
    if (n) { e.preventDefault(); n.focus() }
  }
  const hucre = (u: Urun, k: Tur) => {
    if (!gorunen(k).includes(u)) return <td className="yok">—</td>
    // Uzun ve şişman boşu ayrı yazılır ama birbirinin yerine geçer: beklenen ve fark ikisinin toplamıdır, şişmanın altında görünür
    const es = k === 'bos' ? urunler.filter((x) => x.ortak === u.id) : [], grup = [u, ...es.filter((x) => gorunen('bos').includes(x))]
    const bekler = k === 'bos' && u.ortak ? [] : (beklenen ?? []).filter((x) => x.urun_id === u.id || es.some((y) => y.id === x.urun_id)), bek = bekler.length ? bekler.reduce((a, x) => a + x[`beklenen_${k}`], 0) : null
    const v = deger(k, u.id), sayilar = grup.map((x) => (deger(k, x.id).trim() ? gecerli(deger(k, x.id)) : null))
    const fark = bek != null && sayilar.every((x) => x != null) && (k === 'dolu' || grup.some((x) => t.bos[x.id] != null)) ? sayilar.reduce<number>((a, x) => a + x!, 0) - bek : 0
    return (
      <td><input id={`ds-${k}-${u.id}`} aria-label={`${u.ad} ${k === 'dolu' ? 'dolu' : 'boş'}`} type="text" inputMode="numeric" placeholder={ana ? '0' : 'Adet'} autoComplete="off" value={v}
        className={yanlis === `${k}-${u.id}` ? 'yanlis' : v !== '' ? 'kayitli' : undefined} onKeyDown={(e) => { if (e.key === 'Enter') toplaYaz(k, u.id, e.currentTarget.value); sonraki(e) }}
        onFocus={(e) => e.target.select()} onBlur={(e) => toplaYaz(k, u.id, e.target.value)} onChange={(e) => { setYanlis(''); sakla({ [k]: { ...t[k], [u.id]: e.target.value } }) }} />
        {bek != null && <small>{es.length > 0 && '12 KG '}beklenen {bek}{fark !== 0 && <b style={{ color: fark < 0 ? 'var(--kirmizi)' : 'var(--yesil)' }}> · {fark > 0 ? '+' : ''}{fark}</b>}</small>}</td>
    )
  }
  const ikili = () => {
    const l = urunler.filter((u) => gorunen('dolu').includes(u) || gorunen('bos').includes(u))
    if (!l.length) return <p>Seçili ürün yok. Ürünler düğmesinden ekleyebilirsin.</p>
    return <table className="ds-ikili"><thead><tr><th>Ürün</th><th>Dolu</th>{!mevcutla && <th>Boş</th>}</tr></thead><tbody>{l.map((u) => <tr key={u.id}><td>{u.ad}</td>{hucre(u, 'dolu')}{!mevcutla && hucre(u, 'bos')}</tr>)}</tbody></table>
  }

  return (
    <div className="ds">
      {telefon && <div className="ds-ust"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="Kürkçü Ticaret" /><div><h2>DEPO</h2><p>Gün sonu depo sayımı</p></div></div>}
      <div className="ds-kart ds-kisi">
        <div><h2>{kisi || depo.ad}</h2><p>{depo.ad}{!telefon && ` · ${tarih(secilenGun)}`}</p></div>
        <div className="ds-dugmeler">
          <button type="button" className="sessiz" onClick={() => { setGecmisAcik(true); gecmisPen.current?.showModal() }}>Rapor özeti</button>
          <button type="button" className="sessiz" onClick={urunlerAc}>Ürünler</button>
        </div>
      </div>
      {kilitli && gitti && !bekleyen.length && (!duzelt || hesapVerildi) ? <div className="ds-kart"><h2>✓ Sayım gönderildi</h2><p>{son}</p>
        {durum && !durum[1] && <p>{durum[0]}</p>}
        {hesapVerildi ? <p>{kasaGizli ? 'Bu deponun hesabı' : 'Hesabınız'} alındı, sayım artık değişmez. Yanlış varsa merkezi arayın.</p> : <button type="button" className="ds-duzelt" onClick={() => { setDurum(null); setDuzelt(true); setSurum((x) => x + 1) }}>Sayımı düzelt</button>}</div> : <form noValidate onSubmit={(e) => { e.preventDefault(); if (!bekle) sor() }}>
        <div className="ds-kart ds-son"><p>{son}{taslakta && <><br /><b>Gönderilmemiş taslak açıldı.</b></>}</p>{taslakta && <button type="button" className="sessiz" onClick={() => { if (!confirm('Yazdığınız taslak silinsin mi?')) return; sil(taslakAd); setDurum(null); setSurum((x) => x + 1) }}>Taslağı sil</button>}</div>
        <div className="ds-kart"><h2>Depoda kalan ürünler</h2><p>{mevcutla ? 'Yalnız yanlış olan dolu adedi değiştirin. Boşlar burada değil, ana depo toplamı satırında yazılır.' : ana ? 'Saydığınız adetleri yazın. Boş bıraktığınız kutu 0 sayılır.' : 'Saydığın miktarı yaz. Ürün yoksa 0 gir.'}</p>{ikili()}</div>
        <div className="ds-gonder">
          <button disabled={bekle}>{duzelt ? 'Düzeltilmiş sayımı gönder' : 'Depo raporunu gönder'}</button>
          {duzelt && <button type="button" className="ikinci" disabled={bekle} onClick={() => { sil(taslakAd); setDurum(null); setDuzelt(false) }}>Vazgeç</button>}
          {bekleyen.length > 0 && <>
            <button type="button" className="ikinci" disabled={bekle} onClick={yeniden}>Gönderimi yeniden dene</button>
            <p>{bekleyen.length > reddedilen.length && `${bekleyen.length - reddedilen.length} rapor gönderilmeyi bekliyor; bağlantı olunca otomatik gönderilecek. `}{reddedilen.length > 0 && `${reddedilen.length} rapor kabul edilmedi: ${reddedilen[0].hata}`}</p>
          </>}
        </div>
      </form>}
      {durum && !(kilitli && gitti && !duzelt && !durum[1] && !bekleyen.length) && <div className={`ds-durum${durum[1] ? ' hata' : ''}`} role="status">{durum[0]}</div>}
      <footer>DEPO · Marmaris</footer>

      <dialog ref={soru} onCancel={(e) => { if (bekle) e.preventDefault() }}>
        <h2>Göndermeden önce</h2>
        <p className="soru">{gunu() === bugunIst() ? 'Bugün' : 'Bu raporun günü için'} depozito iadesi, münferit satış, arızalı tüp veya patlak damacana değişimi yaptınız mı?</p>
        <div className="ds-cevap">
          <button type="button" disabled={bekle} onClick={() => gonder(false)}>Hayır, raporu gönder</button>
          {!notAcik && <button type="button" className="ikinci" disabled={bekle} onClick={() => setNotAcik(true)}>Evet, not ekle</button>}
        </div>
        {notAcik && <>
          <label className="notu">İşlem notu<textarea autoFocus rows={5} maxLength={2000} placeholder="Yapılan işlemi ve ürün/adet bilgisini yazın." value={t.not} onChange={(e) => { setSoruHata(''); sakla({ not: e.target.value }) }} /></label>
          <button type="button" className="ds-gon" disabled={bekle} onClick={() => gonder(true)}>Notla raporu gönder</button>
        </>}
        <div style={{ marginTop: 16 }}><button type="button" className="sessiz" disabled={bekle} onClick={() => soru.current?.close()}>Vazgeç</button></div>
        {soruHata && <p role="status" style={{ color: 'var(--kirmizi)', margin: '12px 0 0' }}>{soruHata}</p>}
      </dialog>

      <dialog ref={urunPen}>
        <div className="ds-bas"><h2>Ürünlerim</h2><button type="button" className="sessiz" aria-label="Ürünleri kapat" onClick={() => urunPen.current?.close()}>✕</button></div>
        <p>Sende olmayan kalemleri kapat. Dolu ve boş ürünlerini ayrı seçebilirsin. Kaydedilmiş adetler saklanır.</p>
        {secim && urunler.map((u) => (
          <div key={u.id} className="ds-secim">
            <span>{u.ad}</span>
            <label><input type="checkbox" checked={secim.dolu.has(u.id)} onChange={() => isaretle('dolu', u.id)} />Dolu</label>
            {u.bos ? <label><input type="checkbox" checked={secim.bos.has(u.id)} onChange={() => isaretle('bos', u.id)} />Boş</label> : <span />}
          </div>
        ))}
        <button type="button" className="ds-tam" onClick={secimKaydet}>Seçimi kaydet</button>
      </dialog>

      <dialog ref={gecmisPen} onClose={() => setGecmisAcik(false)}>
        {gecmisAcik && <Gecmis depo={depo.id} plasiyer={kasaGizli ? null : plasiyer} urunler={urunler} bekleyenler={bekleyen.map((r) => r.gun)} kapat={() => gecmisPen.current?.close()} />}
      </dialog>
    </div>
  )
}

// Son 7 günün raporları; kasası kapatılmış günlerde plasiyerin nakit ve kart toplamı da görünür
function Gecmis({ depo, plasiyer, urunler, bekleyenler, kapat }: { depo: number; plasiyer: number | null; urunler: Urun[]; bekleyenler: string[]; kapat: () => void }) {
  const gunler = Array.from({ length: 7 }, (_, i) => bugunIst(i)), ilk = gunler[6]
  const [g, setG] = useState<Gonderim[] | null>(null)
  const [s, setS] = useState<Sayilan[]>([])
  const [kasa, setKasa] = useState<Record<string, string>>({})
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    setHata('')
    const [a, b, k] = await Promise.all([
      sb.from('depo_sayim_gonderim').select('gun, zaman, revizyon, islem_notu, islem_var').eq('depo_id', depo).gte('gun', ilk),
      sb.from('depo_sayim').select('gun, urun_id, dolu, bos, dolu_sayildi, bos_sayildi').eq('depo_id', depo).gte('gun', ilk),
      sb.from('kasa_gunu').select('gun').gte('gun', ilk).not('kapandi', 'is', null),
    ])
    const e = a.error ?? b.error
    if (e) { setHata(`Geçmiş raporlar alınamadı. ${hataMetni(e)}`); return }
    setG(a.data as Gonderim[]); setS(b.data as Sayilan[])
    if (!plasiyer) return
    const l = await Promise.all((k.data ?? []).map(async ({ gun }) => {
      const { data } = await sb.rpc('gunluk_kasa', { p_gun: gun })
      const r = ((data ?? []) as { plasiyer_id: number; nakit: number; pos: Record<string, number> | null }[]).find((x) => x.plasiyer_id === plasiyer)
      return [gun, r ? `Nakit: ${tl(r.nakit)} · Kart satış: ${tl(Object.values(r.pos ?? {}).reduce((x, y) => x + Number(y), 0))}` : ''] as const
    }))
    setKasa(Object.fromEntries(l))
  }, [depo, ilk, plasiyer])
  useEffect(() => { void yukle() }, [yukle])
  const ad = (id: number) => urunler.find((u) => u.id === id)?.ad ?? String(id)
  const sira = (l: Sayilan[]) => urunler.flatMap((u) => l.filter((x) => x.urun_id === u.id))
  return (
    <>
      <div className="ds-bas"><h2>Geçmiş raporlar</h2><div><button type="button" className="sessiz" onClick={() => void yukle()}>Yenile</button><button type="button" className="sessiz" aria-label="Rapor özetini kapat" onClick={kapat}>✕</button></div></div>
      <p>{tarih(ilk)} – {tarih(gunler[0])} · Bugün dahil</p>
      {hata ? <p>{hata}</p> : !g ? <p>Yükleniyor…</p> : gunler.map((gun) => {
        const r = g.find((x) => x.gun === gun), bekliyor = bekleyenler.includes(gun), k = kasa[gun]
        if (!r) return <div key={gun} className="ds-gecmis"><strong>{tarih(gun)}</strong> <span className="d yok">{bekliyor ? 'Gönderim bekliyor' : 'Rapor gönderilmedi'}{k && ` · ${k}`}</span></div>
        const dolu = sira(s.filter((x) => x.gun === gun && x.dolu_sayildi)), bos = sira(s.filter((x) => x.gun === gun && x.bos_sayildi))
        return (
          <details key={gun} className="ds-gecmis">
            <summary><span>{tarih(gun)}</span><span className="d">{dolu.length} ürün{r.islem_notu && ' · Not var'}{bekliyor && ' · Yeni gönderim bekliyor'}{k && ` · ${k}`}</span></summary>
            <p>Gönderildi: {saatli(r.zaman)} · {r.revizyon}. sürüm</p>
            {k && <p>{k} (kasa kapatıldı)</p>}
            <div className="ds-stok">{dolu.map((x) => [<span key={x.urun_id}>{ad(x.urun_id)}</span>, <strong key={`n${x.urun_id}`}>{x.dolu} adet</strong>])}</div>
            {bos.length > 0 && <><h3>BOŞLAR</h3><div className="ds-stok">{bos.map((x) => [<span key={x.urun_id}>{ad(x.urun_id)}</span>, <strong key={`n${x.urun_id}`}>{x.bos} adet</strong>])}</div></>}
            <p>{r.islem_notu ? `İşlem notu: ${r.islem_notu}` : 'Depozito iadesi / münferit satış / ürün değişimi: Hayır.'}</p>
          </details>
        )
      })}
    </>
  )
}
