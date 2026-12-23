import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, tarih, tl } from '../lib/format'
import { AKTARICI_AYAR, AktariciYok, adaylar, arnivaVeri, cariAc, siparisGonder, yeniKimlik, type ACari, type AStok, type AVeri } from '../lib/arniva'
import './arniva.css'

type S = {
  id: number; fis_no: number; durum: string; tip: string | null; olusturuldu: string; teslim_zamani: string | null; odeme_yontemi: string | null; musteri_id: number | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null; vergi_no: string | null; vergi_dairesi: string | null } | null
  satirlar: { id: number; adet: number; birim_fiyat: number; urun_id: number; urun: { kod: string | null; ad: string; kdv: number | null } | null }[]
}
type Esleme = { id: string; kodu: string | null; adi: string }
type Gonderim = { siparis_id: number; irsaliye_id: string; durum: string; fisno: string | null; mesaj: string | null }
const ODEME: Record<string, string> = { nakit: 'Nakit', kart: 'Kredi Kartı', havale: 'Banka', cek: 'Çek / Senet' }
const SECIM = 'id, fis_no, durum, tip, olusturuldu, teslim_zamani, odeme_yontemi, musteri_id, musteri:musteri_id(ad, soyad, unvan, vergi_no, vergi_dairesi), satirlar:siparis_satir(id, adet, birim_fiyat, urun_id, urun:urun_id(kod, ad, kdv))'
const tutar = (x: S) => x.satirlar.reduce((t, s) => t + Number(s.adet) * Number(s.birim_fiyat), 0)
const yerel = (z: string) => new Date(+new Date(z) + 3 * 3600e3).toISOString()
const kontrol = <T,>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data }
const subeOku = (f: string) => { try { return localStorage.getItem(`arniva_sube_${f}`) ?? '' } catch { return '' } }

export default function ArnivaPencere({ idler, kapat }: { idler: number[]; kapat: (gonderildi: boolean) => void }) {
  const [veri, setVeri] = useState<AVeri | null>(null)
  const [liste, setListe] = useState<S[]>([])
  const [cari, setCari] = useState<Record<number, Esleme>>({})
  const [stok, setStok] = useState<Record<number, Esleme>>({})
  const [giden, setGiden] = useState<Record<number, Gonderim>>({})
  const [banka, setBanka] = useState<Set<number>>(new Set())
  const [cikar, setCikar] = useState<Set<number>>(new Set())
  const [sube, setSube] = useState('')
  const [hata, setHata] = useState(''), [yok, setYok] = useState(false)
  const [is, setIs] = useState(''), [oldu, setOldu] = useState(false)

  const yukle = useCallback(async () => {
    setHata(''); setYok(false)
    try {
      const v = await arnivaVeri()
      const l: S[] = [], g: Gonderim[] = []
      for (let i = 0; i < idler.length; i += 150) {
        const p = idler.slice(i, i + 150)
        l.push(...kontrol(await sb.from('siparis').select(SECIM).in('id', p)) as unknown as S[])
        g.push(...kontrol(await sb.from('arniva_gonderim').select('siparis_id, irsaliye_id, durum, fisno, mesaj').eq('firma', v.firma).in('siparis_id', p)) as Gonderim[])
      }
      const m = [...new Set(l.map((x) => x.musteri_id).filter((x): x is number => x != null))], c: Record<number, Esleme> = {}, b = new Set<number>()
      for (let i = 0; i < m.length; i += 150) {
        const p = m.slice(i, i + 150)
        for (const x of kontrol(await sb.from('arniva_cari').select('musteri_id, cari_id, kodu, adi').eq('firma', v.firma).in('musteri_id', p)) ?? []) c[x.musteri_id] = { id: x.cari_id, kodu: x.kodu, adi: x.adi }
        for (const x of kontrol(await sb.from('tahsilat').select('musteri_id').eq('yontem', 'havale').neq('durum', 'silindi').in('musteri_id', p)) ?? []) b.add(x.musteri_id)
      }
      const st = kontrol(await sb.from('arniva_stok').select('urun_id, stok_id, kodu, adi').eq('firma', v.firma)) ?? []
      l.sort((x, y) => x.id - y.id)
      setListe(l); setGiden(Object.fromEntries(g.map((x) => [x.siparis_id, x]))); setCari(c); setBanka(b)
      setStok(Object.fromEntries(st.map((x) => [x.urun_id, { id: x.stok_id, kodu: x.kodu, adi: x.adi }])))
      const d = subeOku(v.firma)
      setSube(v.subeler.some((x) => x.id === d) ? d : (v.subeler.length === 1 ? v.subeler[0] : v.subeler.find((x) => x.merkez))?.id ?? '')
      setVeri(v)
    } catch (e) { hataKaydet(e); setYok(e instanceof AktariciYok); setHata(hataMetni(e)) }
  }, [idler])
  useEffect(() => { yukle() }, [yukle])

  const cariYaz = async (musteri: number, c: ACari) => {
    const { error } = await sb.from('arniva_cari').upsert({ firma: veri!.firma, musteri_id: musteri, cari_id: c.id, kodu: c.kodu, adi: c.adi })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setCari((e) => ({ ...e, [musteri]: { id: c.id, kodu: c.kodu, adi: c.adi } }))
  }
  const stokYaz = async (urun: number, s: AStok) => {
    const { error } = await sb.from('arniva_stok').upsert({ firma: veri!.firma, urun_id: urun, stok_id: s.id, kodu: s.kodu, adi: s.adi })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setStok((e) => ({ ...e, [urun]: { id: s.id, kodu: s.kodu, adi: s.adi } }))
  }

  const urunler = useMemo(() => {
    const m = new Map<number, NonNullable<S['satirlar'][number]['urun']>>()
    for (const x of liste) for (const s of x.satirlar) if (s.urun) m.set(s.urun_id, s.urun)
    return [...m]
  }, [liste])
  const kart = (urun: number) => veri?.stoklar.find((k) => k.id === stok[urun]?.id)
  /** Sipariş neden gönderilemez; boşsa hazırdır */
  const engel = (x: S) => x.durum !== 'teslim' || !x.teslim_zamani ? 'Teslim edilmemiş'
    : x.tip === 'ariza' ? 'Arıza kaydı'
    : !x.satirlar.length ? 'Ürün yok'
    : x.satirlar.some((s) => Number(s.adet) <= 0 || Number(s.birim_fiyat) < 0) ? 'İade içeriyor, Arniva’ya elle girin'
    : x.satirlar.some((s) => s.urun?.kdv == null) ? 'Üründe KDV oranı yok'
    : !x.musteri_id || !cari[x.musteri_id] ? 'Cari seçilmedi'
    : x.satirlar.some((s) => !stok[s.urun_id]) ? 'Ürün eşleşmedi'
    : x.satirlar.some((s) => !kart(s.urun_id)) ? 'Eşleşen stok kartı Arniva’da yok' : ''
  const gidecek = liste.filter((x) => giden[x.id]?.durum !== 'gitti' && !cikar.has(x.id) && !engel(x))

  const gonder = async () => {
    if (!veri || !sube || !gidecek.length) return
    if (!confirm(`Arniva firma ${veri.firma} · Alınan Siparişler’e ${gidecek.length} sipariş yazılacak.\nToplam: ${tl(gidecek.reduce((t, x) => t + tutar(x), 0))}\n\nGönderilsin mi?`)) return
    setHata('')
    for (const [i, x] of gidecek.entries()) {
      setIs(`Gönderiliyor: ${i + 1} / ${gidecek.length}`)
      let g: Gonderim | undefined
      try {
        // Kimlik önce kaydedilir: bağlantı koparsa yeniden denemede aynı sipariş aranır, ikincisi oluşmaz
        kontrol(await sb.from('arniva_gonderim').upsert({ firma: veri.firma, siparis_id: x.id, irsaliye_id: yeniKimlik() }, { onConflict: 'firma,siparis_id', ignoreDuplicates: true }))
        g = kontrol(await sb.from('arniva_gonderim').select('siparis_id, irsaliye_id, durum, fisno, mesaj').eq('firma', veri.firma).eq('siparis_id', x.id).single()) as Gonderim
        if (g.durum !== 'gitti') {
          const z = yerel(x.teslim_zamani!)
          const gun = z.slice(0, 10)
          const c = await siparisGonder(veri.firma, {
            id: g.irsaliye_id, belgeno: `KT-${x.fis_no}`, tarih: gun, saat: z.slice(11, 19), opsiyongun: 0, opsiyontarih: gun, teslimatgun: 0, teslimattarih: gun, sube_id: sube, cari_id: cari[x.musteri_id!].id, indirimkdvdahil: 0,
            aciklama: `Kürkçü sipariş fişi ${x.fis_no}`,
            kalemler: x.satirlar.map((s) => ({ id: yeniKimlik(), tip: 1, kart_id: stok[s.urun_id].id, birim_id: kart(s.urun_id)!.birim_id, miktar: Number(s.adet), fiyatdov: Number(s.birim_fiyat), kdv: Number(s.urun!.kdv), kdvdahil: 1 })),
          })
          const fark = c.tutar != null && Math.abs(c.tutar - tutar(x)) > 0.05 ? `Tutar farklı: bizde ${tl(tutar(x))}, Arniva’da ${tl(c.tutar)}` : null
          g = { ...g, durum: 'gitti', fisno: c.fisno, mesaj: fark }
          kontrol(await sb.from('arniva_gonderim').update({ durum: 'gitti', fisno: c.fisno, tutar: c.tutar, mesaj: fark, zaman: new Date().toISOString() }).eq('firma', veri.firma).eq('siparis_id', x.id))
        }
        const son = g
        setGiden((e) => ({ ...e, [x.id]: son })); setOldu(true)
      } catch (e) {
        hataKaydet(e)
        const mesaj = hataMetni(e)
        if (g && g.durum !== 'gitti') {
          await sb.from('arniva_gonderim').update({ durum: 'hata', mesaj }).eq('firma', veri.firma).eq('siparis_id', x.id).neq('durum', 'gitti')
          const son = { ...g, durum: 'hata', mesaj }
          setGiden((s) => ({ ...s, [x.id]: son }))
        }
        if (!g || g.durum === 'gitti' || e instanceof AktariciYok) { setHata(`${mesaj} Kalan siparişler gönderilmedi; yeniden deneyebilirsiniz.`); break }
      }
    }
    setIs('')
  }
  const cikarYaz = (id: number) => setCikar((s) => { const y = new Set(s); if (!y.delete(id)) y.add(id); return y })

  return (
    <div className="pencere-arka">
      <div className="pencere arniva" role="dialog" aria-label="Arniva'ya gönder">
        <header><h2>Arniva'ya Sipariş Gönder <small style={{ fontWeight: 400 }}>(Alınan Siparişler)</small></h2>{veri && <span className="firma">Firma {veri.firma.replace('/', ' · Dönem ')}</span>}</header>
        <div className="ic">
          {hata && <div className="k-mesaj hata" style={{ margin: '0 0 12px' }}>{hata} {yok && <>Aktarıcı kuruluysa <a href={AKTARICI_AYAR} target="_blank" rel="noreferrer">ayar sayfasını</a> açıp kontrol edin. </>}{!is && <button className="baglanti" onClick={yukle}>Yeniden Dene</button>}</div>}
          {!veri ? !hata && <p>Arniva'dan cari ve stok listesi alınıyor…</p> : <>
            {urunler.some(([id]) => !stok[id]) && <>
              <h3>Önce Ürünleri Eşleştirin (Bir Kez Yapılır)</h3>
              <table className="k-tablo"><thead><tr><th>Bizdeki ürün</th><th>KDV</th><th>Arniva stok kartı</th></tr></thead><tbody>
                {urunler.filter(([id]) => !stok[id]).map(([id, u]) => <tr key={id}><td>{u.ad}<br /><small>{u.kod}</small></td><td>%{u.kdv}</td><td><Sec ad={u.ad} liste={veri.stoklar} sec={(s) => stokYaz(id, s)} ek={(s) => (s.kdv != null ? `KDV %${s.kdv}` : '')} /></td></tr>)}
              </tbody></table>
            </>}
            <h3>Siparişler</h3>
            <table className="k-tablo"><thead><tr><th /><th>Fiş</th><th>Teslim</th><th>Müşteri</th><th>Arniva carisi</th><th>Ürünler</th><th className="sag">Tutar</th><th>Durum</th></tr></thead><tbody>
              {liste.map((x) => {
                const g = giden[x.id], gitti = g?.durum === 'gitti', n = engel(x), c = x.musteri_id != null ? cari[x.musteri_id] : undefined
                const bankali = x.odeme_yontemi === 'havale' || (x.musteri_id != null && banka.has(x.musteri_id))
                return <tr key={x.id} className={gitti ? 'gitti' : n ? 'engel' : ''}>
                  <td><input type="checkbox" aria-label={`Fiş ${x.fis_no} gönderilsin`} disabled={gitti || !!n || !!is} checked={!gitti && !n && !cikar.has(x.id)} onChange={() => cikarYaz(x.id)} /></td>
                  <td>{x.fis_no}</td><td>{x.teslim_zamani ? tarih(x.teslim_zamani) : ''}</td>
                  <td><b>{adSoyad(x.musteri ?? {})}</b>{bankali && <span className="banka">Banka ödemesi var</span>}<br /><small>{ODEME[x.odeme_yontemi ?? ''] ?? 'Cari'}</small></td>
                  <td>{x.musteri_id == null || x.durum !== 'teslim' || x.tip === 'ariza' ? '' : <CariSec key={c?.id ?? 'yok'} x={x} c={c} veri={veri} kilit={gitti || !!is} sec={(y) => cariYaz(x.musteri_id!, y)}
                    acildi={(y) => { setVeri((v) => v && { ...v, cariler: [...v.cariler, y] }); return cariYaz(x.musteri_id!, y) }} />}</td>
                  <td>{x.satirlar.map((s) => <div key={s.id}>{Number(s.adet)} × {s.urun?.ad}</div>)}</td>
                  <td className="sag">{tl(tutar(x))}</td>
                  <td>{gitti ? <span className="tamam-yazi">✓ Arniva sipariş {g.fisno}</span> : n || (g?.durum === 'hata' ? '' : cikar.has(x.id) ? 'Gönderilmeyecek' : 'Hazır')}{g?.mesaj && <div className="hata-yazi">{g.mesaj}</div>}</td>
                </tr>
              })}
            </tbody></table>
          </>}
        </div>
        <footer>
          {veri && <label>ARNİVA ŞUBESİ <select className="k-kutu" value={sube} disabled={!!is} onChange={(e) => { setSube(e.target.value); try { localStorage.setItem(`arniva_sube_${veri.firma}`, e.target.value) } catch { /* hatırlanmasa da olur */ } }}>
            <option value="">Seçin…</option>{veri.subeler.map((d) => <option key={d.id} value={d.id}>{d.adi}</option>)}</select></label>}
          <span className="bosluk">{is || (veri && `${gidecek.length} sipariş · ${tl(gidecek.reduce((t, x) => t + tutar(x), 0))}`)}</span>
          <button className="k-btn beyaz" disabled={!!is} onClick={() => kapat(oldu)}>Kapat</button>
          <button className="k-btn yesil" disabled={!veri || !sube || !gidecek.length || !!is} onClick={gonder}>Arniva'ya Gönder</button>
        </footer>
      </div>
    </div>
  )
}

export function Sec<T extends { id: string; kodu: string; adi: string; unvan?: string }>({ ad, liste, sec, ek }: { ad: string; liste: T[]; sec: (x: T) => void; ek?: (x: T) => string }) {
  const [q, setQ] = useState('')
  const l = useMemo(() => adaylar(q.trim() || ad, liste, q.trim() ? 0.15 : 0.35, q.trim() ? 8 : 3), [q, ad, liste])
  return <div className="sec-kutu">
    <input className="k-kutu" placeholder="Arniva’da ara: ad ya da kod" aria-label={`${ad} için Arniva’da ara`} value={q} onChange={(e) => setQ(e.target.value)} />
    {l.length > 0 ? <ul>{l.map((x) => <li key={x.id}><button onClick={() => sec(x)}>{x.adi} <small>{x.kodu} {ek?.(x)}</small></button></li>)}</ul> : <small>{q.trim() ? 'Bulunamadı.' : 'Benzer kayıt yok, arayın.'}</small>}
  </div>
}

export function CariSec({ x, c, veri, kilit, sec, acildi }: { x: { musteri: S['musteri'] }; c?: Esleme; veri: AVeri; kilit: boolean; sec: (c: ACari) => void; acildi: (c: ACari) => Promise<void> }) {
  const ad = adSoyad(x.musteri ?? {})
  const [ac, setAc] = useState(false), [yeni, setYeni] = useState(false)
  const [f, setF] = useState({ kodu: '', adi: ad.slice(0, 50), vno: x.musteri?.vergi_no ?? '', vdairesi: x.musteri?.vergi_dairesi ?? '' })
  const [bekle, setBekle] = useState(false), [hata, setHata] = useState('')
  if (c && !ac) return <>{c.adi}<br /><small>{c.kodu}</small> {!kilit && <button className="baglanti" onClick={() => setAc(true)}>Değiştir</button>}</>
  if (kilit) return null
  const kaydet = async () => {
    if (!f.kodu.trim() || !f.adi.trim()) return setHata('Cari kodu ve adı gerekli.')
    if (veri.cariler.some((y) => y.kodu === f.kodu.trim())) return setHata('Bu kod Arniva’da kullanılıyor.')
    setBekle(true); setHata('')
    try { await acildi(await cariAc(veri.firma, { id: yeniKimlik(), kodu: f.kodu.trim(), adi: f.adi.trim(), unvan: ad, vno: f.vno.trim(), vdairesi: f.vdairesi.trim() })) }
    catch (e) { hataKaydet(e); setHata(hataMetni(e)); setBekle(false) }
  }
  if (yeni) return <div className="yeni-cari">
    <input className="k-kutu" placeholder="Cari kodu" aria-label="Cari kodu" value={f.kodu} onChange={(e) => setF({ ...f, kodu: e.target.value })} />
    <input className="k-kutu" placeholder="Adı" aria-label="Cari adı" maxLength={50} value={f.adi} onChange={(e) => setF({ ...f, adi: e.target.value })} />
    <input className="k-kutu" placeholder="TC kimlik / vergi no" aria-label="TC kimlik ya da vergi no" maxLength={11} value={f.vno} onChange={(e) => setF({ ...f, vno: e.target.value.replace(/\D/g, '') })} />
    <input className="k-kutu" placeholder="Vergi dairesi (şirketse)" aria-label="Vergi dairesi" maxLength={20} value={f.vdairesi} onChange={(e) => setF({ ...f, vdairesi: e.target.value })} />
    {hata && <small className="hata-yazi">{hata}</small>}
    <span><button className="k-btn mavi" disabled={bekle} onClick={kaydet}>{bekle ? 'Açılıyor…' : 'Arniva’da Aç'}</button> <button className="k-btn beyaz" disabled={bekle} onClick={() => setYeni(false)}>Vazgeç</button></span>
  </div>
  return <><Sec ad={ad} liste={veri.cariler} sec={(y) => { setAc(false); sec(y) }} /><button className="baglanti" onClick={() => setYeni(true)}>+ Yeni Cari Aç</button></>
}
