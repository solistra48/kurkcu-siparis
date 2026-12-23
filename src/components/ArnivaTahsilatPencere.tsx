import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, tarih, tl } from '../lib/format'
import { AKTARICI_AYAR, AktariciYok, arnivaVeri, tahsilatGonder, yeniKimlik, type ACari, type AVeri } from '../lib/arniva'
import { CariSec } from './ArnivaPencere'
import { tahYontem, type Tah } from '../pages/Arniva'
import './arniva.css'

type Esleme = { id: string; kodu: string | null; adi: string }
type Hesap = { hesap_id: string; kodu: string | null; adi: string | null }
type Gonderim = { durum: string; fisno: string | null; mesaj: string | null }
// Arniva'ya yazılıp yazılmadığı bilinmeyen gönderim: Arniva'da bakılmadan yeniden gönderilmez
const bakilmali = (g?: Gonderim) => g?.durum === 'hata' && /Yeniden göndermeyin|Yeniden göndermeden önce/.test(g.mesaj ?? '')
// Nakit kasa fişi (31 cari tahsilat; nakit iade 32 cari ödeme), banka banka fişi (51 gelen havale), kredi kartı banka fişi (61 kredi kartı tahsil)
type Plan = { tur: 'kasa' | 'banka'; tip: 31 | 32 | 51 | 61; anahtar: string; ad: string } | { engel: string }

const yerel = (z: string) => new Date(+new Date(z) + 3 * 3600e3).toISOString()
const kontrol = <T,>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data }

function plan(x: Tah): Plan {
  if (x.yontem === 'cek') return { engel: 'Çek / senet buradan gitmez' }
  if (x.yontem === 'nakit' && !x.avans) return { tur: 'kasa', tip: 31, anahtar: 'kasa', ad: 'Kasa' }
  if (x.yontem === 'iade') return { tur: 'kasa', tip: 32, anahtar: 'kasa', ad: 'Kasa' }
  if (!x.pos_id) return { engel: x.yontem === 'havale' ? 'Banka seçilmemiş' : 'POS seçilmemiş' }
  if (x.yontem === 'kart' || x.avans) return { tur: 'banka', tip: 61, anahtar: `kart:${x.pos_id}`, ad: x.pos?.ad ?? 'POS' }
  if (x.yontem === 'havale') return { tur: 'banka', tip: 51, anahtar: `havale:${x.pos_id}`, ad: x.pos?.ad ?? 'Banka' }
  return { engel: 'Bu ödeme şekli gönderilmez' }
}

// Tahsilatları Arniva'ya gönderme penceresi: cari ve kasa / banka hesabı bir kez eşleştirilir, sonra her tahsilat Arniva'da kasa ya da banka fişi olur.
// Her tahsilatın Arniva kimliği göndermeden önce saklanır: bağlantı koparsa yeniden denemede önce Arniva'da aranır, ikincisi oluşmaz.
export default function ArnivaTahsilatPencere({ liste, kapat }: { liste: Tah[]; kapat: (degisti: boolean) => void }) {
  const [veri, setVeri] = useState<AVeri | null>(null)
  const [cari, setCari] = useState<Record<number, Esleme>>({})
  const [hesap, setHesap] = useState<Record<string, Hesap>>({})
  const [giden, setGiden] = useState<Record<number, Gonderim>>({})
  const [hata, setHata] = useState(''), [yok, setYok] = useState(false), [degisti, setDegisti] = useState(false), [is, setIs] = useState('')

  const yukle = useCallback(async () => {
    setHata(''); setYok(false)
    try {
      const v = await arnivaVeri()
      const m = [...new Set(liste.map((x) => x.musteri_id).filter((x): x is number => x != null))], c: Record<number, Esleme> = {}
      for (let i = 0; i < m.length; i += 150) {
        for (const x of kontrol(await sb.from('arniva_cari').select('musteri_id, cari_id, kodu, adi').eq('firma', v.firma).in('musteri_id', m.slice(i, i + 150))) ?? []) c[x.musteri_id] = { id: x.cari_id, kodu: x.kodu, adi: x.adi }
      }
      const h: Record<string, Hesap> = {}
      for (const x of kontrol(await sb.from('arniva_hesap').select('anahtar, hesap_id, kodu, adi').eq('firma', v.firma)) ?? []) h[x.anahtar] = x
      // Nakit için Arniva'nın varsayılan kasası kendiliğinden seçilir
      const vk = v.kasalar?.find((k) => k.varsayilan) ?? (v.kasalar?.length === 1 ? v.kasalar[0] : undefined)
      if (!h.kasa && vk) {
        kontrol(await sb.from('arniva_hesap').upsert({ firma: v.firma, anahtar: 'kasa', hesap_id: vk.id, kodu: vk.kodu, adi: vk.adi }))
        h.kasa = { hesap_id: vk.id, kodu: vk.kodu, adi: vk.adi }
      }
      const g: Record<number, Gonderim> = {}
      for (const x of kontrol(await sb.from('arniva_tahsilat').select('tahsilat_id, durum, fisno, mesaj').eq('firma', v.firma).in('tahsilat_id', liste.map((y) => y.id))) ?? []) g[x.tahsilat_id] = x
      setCari(c); setHesap(h); setGiden(g); setVeri(v)
    } catch (e) { hataKaydet(e); setYok(e instanceof AktariciYok); setHata(hataMetni(e)) }
  }, [liste])
  useEffect(() => { yukle() }, [yukle])

  const cariYaz = async (musteri: number, c: ACari) => {
    const { error } = await sb.from('arniva_cari').upsert({ firma: veri!.firma, musteri_id: musteri, cari_id: c.id, kodu: c.kodu, adi: c.adi })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setDegisti(true); setCari((e) => ({ ...e, [musteri]: { id: c.id, kodu: c.kodu, adi: c.adi } }))
  }
  const hesapYaz = async (anahtar: string, id: string) => {
    const k = [...(veri!.kasalar ?? []), ...(veri!.bankalar ?? [])].find((x) => x.id === id)
    if (!k) return
    const { error } = await sb.from('arniva_hesap').upsert({ firma: veri!.firma, anahtar, hesap_id: k.id, kodu: k.kodu, adi: k.adi })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setHesap((e) => ({ ...e, [anahtar]: { hesap_id: k.id, kodu: k.kodu, adi: k.adi } }))
  }

  const tahsilatVar = !!veri && (veri.kasalar?.length ?? 0) + (veri.bankalar?.length ?? 0) > 0
  const engel = (x: Tah) => {
    const p = plan(x)
    if ('engel' in p) return p.engel
    if (giden[x.id]?.durum === 'gitti') return ''
    if (bakilmali(giden[x.id])) return 'Önce Arniva\'da bakın'
    if (!x.musteri_id) return 'Müşterisi yok'
    if (!cari[x.musteri_id]) return 'Cari seçilmedi'
    if (!hesap[p.anahtar]) return p.tur === 'kasa' ? 'Kasa seçilmedi' : 'Banka hesabı seçilmedi'
    return ''
  }
  const gidecek = liste.filter((x) => !engel(x) && giden[x.id]?.durum !== 'gitti')
  const topla = (l: Tah[]) => l.reduce((t, x) => t + (x.yontem === 'iade' ? -1 : 1) * Number(x.tutar), 0)
  const musteriler = [...new Map(liste.filter((x) => x.musteri_id != null).map((x) => [x.musteri_id!, x])).values()]
  const anahtarlar = [...new Map(liste.map(plan).flatMap((p) => ('engel' in p ? [] : [[p.anahtar, p] as const]))).values()]

  const gonder = async () => {
    if (!veri || !gidecek.length) return
    if (!confirm(`Arniva firma ${veri.firma} · ${gidecek.length} tahsilat kasa / banka fişi olarak yazılacak.\nToplam: ${tl(topla(gidecek))}\n\nGönderilsin mi?`)) return
    setHata('')
    for (const [i, x] of gidecek.entries()) {
      setIs(`Gönderiliyor: ${i + 1} / ${gidecek.length}`)
      const p = plan(x) as Exclude<Plan, { engel: string }>
      let g: (Gonderim & { arniva_id: string; fis_id?: string | null }) | undefined
      try {
        kontrol(await sb.from('arniva_tahsilat').upsert({ firma: veri.firma, tahsilat_id: x.id, arniva_id: yeniKimlik(), durum: 'gonderiliyor', tutar: x.tutar }, { onConflict: 'firma,tahsilat_id', ignoreDuplicates: true }))
        g = kontrol(await sb.from('arniva_tahsilat').select('arniva_id, fis_id, durum, fisno, mesaj').eq('firma', veri.firma).eq('tahsilat_id', x.id).single()) as Gonderim & { arniva_id: string; fis_id: string | null }
        if (g.durum === 'elle') throw new Error('Bu tahsilat Arniva\'ya elle işlenmiş olarak işaretli; önce işareti kaldırın.')
        if (!g.arniva_id) {
          kontrol(await sb.from('arniva_tahsilat').update({ arniva_id: yeniKimlik() }).eq('firma', veri.firma).eq('tahsilat_id', x.id).is('arniva_id', null))
          g = kontrol(await sb.from('arniva_tahsilat').select('arniva_id, durum, fisno, mesaj').eq('firma', veri.firma).eq('tahsilat_id', x.id).single()) as Gonderim & { arniva_id: string }
        }
        if (g.durum !== 'gitti') {
          const z = yerel(x.zaman), h = hesap[p.anahtar].hesap_id
          const c = await tahsilatGonder(veri.firma, {
            id: g.arniva_id, tur: p.tur, tip: p.tip, tarih: z.slice(0, 10), saat: z.slice(11, 19), ...(p.tur === 'kasa' ? { kasa_id: h } : { bankahesap_id: h }),
            tutardov: Number(x.tutar), cari_id: cari[x.musteri_id!].id, belgeno: `KT-T${x.id}`, fis_id: g.fis_id ?? null,
            aciklama: [`Kürkçü tahsilat ${x.id}`, tahYontem(x), x.makbuz_no && `makbuz ${x.makbuz_no}`, x.plasiyer?.ad].filter(Boolean).join(' · ').slice(0, 120),
          })
          const fark = c.tutar != null && Math.abs(Number(c.tutar) - Number(x.tutar)) > 0.05 ? `Tutar farklı: bizde ${tl(x.tutar)}, Arniva'da ${tl(Number(c.tutar))}` : null
          g = { ...g, durum: 'gitti', fisno: c.fisno, mesaj: fark }
          kontrol(await sb.from('arniva_tahsilat').update({ durum: 'gitti', fisno: c.fisno, fis_id: c.fis_id || null, mesaj: fark, zaman: new Date().toISOString() }).eq('firma', veri.firma).eq('tahsilat_id', x.id))
        }
        const son = g
        setGiden((e) => ({ ...e, [x.id]: son })); setDegisti(true)
      } catch (e) {
        hataKaydet(e)
        const mesaj = hataMetni(e)
        if (g && !['gitti', 'elle'].includes(g.durum)) {
          await sb.from('arniva_tahsilat').update({ durum: 'hata', mesaj }).eq('firma', veri.firma).eq('tahsilat_id', x.id).not('durum', 'in', '(gitti,elle)')
          const son = { ...g, durum: 'hata', mesaj }
          setGiden((s) => ({ ...s, [x.id]: son })); setDegisti(true)
        }
        if (!g || ['gitti', 'elle'].includes(g.durum) || e instanceof AktariciYok) { setHata(`${mesaj} Kalan tahsilatlar gönderilmedi; yeniden deneyebilirsiniz.`); break }
      }
    }
    setIs('')
  }

  // Arniva'da bakıldı, fiş yok: yeniden gönderilebilir
  const arnivadaYok = async (x: Tah) => {
    if (!veri || !confirm(`Arniva'da KT-T${x.id} belge numaralı fiş YOK mu? Varsa "Vazgeç" deyip listede "Elle işlendi" kullanın; yoksa yeniden gönderilebilir.`)) return
    const { error } = await sb.from('arniva_tahsilat').update({ mesaj: 'Arniva\'da yok denildi' }).eq('firma', veri.firma).eq('tahsilat_id', x.id).eq('durum', 'hata')
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setGiden((e) => ({ ...e, [x.id]: { ...e[x.id], mesaj: 'Arniva\'da yok denildi' } }))
  }

  const secenekler = (p: Exclude<Plan, { engel: string }>) => p.tur === 'kasa'
    ? (veri?.kasalar ?? []).filter((k) => !k.doviz || ['TL', 'TRY'].includes(k.doviz.toUpperCase()))
    : (veri?.bankalar ?? []).filter((b) => !b.sirket_karti && (p.tip === 61 ? b.pos : !b.pos))

  return (
    <div className="pencere-arka">
      <div className="pencere arniva" role="dialog" aria-label="Tahsilatları Arniva'ya gönder">
        <header><h2>Arniva'ya Tahsilat Gönder</h2>{veri && <span className="firma">Firma {veri.firma.replace('/', ' · Dönem ')}</span>}</header>
        <div className="ic">
          {hata && <div className="k-mesaj hata" style={{ margin: '0 0 12px' }}>{hata} {yok && <>Aktarıcı kuruluysa <a href={AKTARICI_AYAR} target="_blank" rel="noreferrer">ayar sayfasını</a> açıp kontrol edin. </>}<button className="baglanti" onClick={yukle}>Yeniden Dene</button></div>}
          {veri && !tahsilatVar && <div className="k-mesaj uyari" style={{ margin: '0 0 12px' }}>Arniva'dan kasa ve banka hesabı gelmedi. Ana bilgisayardaki ApiP.exe tahsilat bölümü olan yeni sürüm değil ya da aktarıcı eski (1.4 gerekir). Yeni sürümleri kurup yeniden deneyin.</div>}
          {!veri ? !hata && <p>Arniva'dan cari, kasa ve banka listesi alınıyor…</p> : <>
            {tahsilatVar && <>
              <h3>Arniva Hesapları</h3>
              <table className="k-tablo"><thead><tr><th>Bizde</th><th>Arniva'da gideceği yer</th></tr></thead><tbody>
                {anahtarlar.map((p) => <tr key={p.anahtar}><td><b>{p.tur === 'kasa' ? 'Nakit' : p.tip === 61 ? `Kredi kartı · ${p.ad}` : `Banka · ${p.ad}`}</b></td>
                  <td><select className="k-kutu" aria-label={`${p.ad} Arniva hesabı`} value={hesap[p.anahtar]?.hesap_id ?? ''} onChange={(e) => hesapYaz(p.anahtar, e.target.value)}>
                    <option value="">{p.tur === 'kasa' ? 'Kasa Seçin' : p.tip === 61 ? 'POS Hesabı Seçin' : 'Banka Hesabı Seçin'}</option>
                    {secenekler(p).map((k) => <option key={k.id} value={k.id}>{k.kodu} · {k.adi}</option>)}
                  </select></td></tr>)}
              </tbody></table>
            </>}
            {musteriler.some((x) => !cari[x.musteri_id!]) && <>
              <h3>Arniva Carisi Seçilmemiş Müşteriler (Bir Kez Yapılır)</h3>
              <table className="k-tablo"><thead><tr><th>Müşteri</th><th>Arniva carisi</th></tr></thead><tbody>
                {musteriler.filter((x) => !cari[x.musteri_id!]).map((x) => <tr key={x.musteri_id}><td><b>{adSoyad(x.musteri ?? {})}</b><br /><small>{x.musteri?.mava_kodu}</small></td>
                  <td><CariSec x={x} veri={veri} kilit={!!is} sec={(y) => cariYaz(x.musteri_id!, y)} acildi={(y) => { setVeri((v) => v && { ...v, cariler: [...v.cariler, y] }); return cariYaz(x.musteri_id!, y) }} /></td></tr>)}
              </tbody></table>
            </>}
            <h3>Tahsilatlar</h3>
            <table className="k-tablo"><thead><tr><th>Tarih</th><th>Müşteri</th><th>Arniva carisi</th><th>Ödeme şekli</th><th>Arniva'da</th><th className="sag">Tutar</th><th>Durum</th></tr></thead><tbody>
              {liste.map((x) => {
                const c = x.musteri_id != null ? cari[x.musteri_id] : undefined, n = engel(x), g = giden[x.id], p = plan(x)
                return <tr key={x.id} className={n ? 'engel' : g?.durum === 'gitti' ? 'gitti' : ''}>
                  <td>{tarih(x.zaman)}</td><td>{adSoyad(x.musteri ?? {})}</td>
                  <td>{c ? <>{c.adi}<br /><small>{c.kodu}</small></> : ''}</td>
                  <td>{tahYontem(x)}{x.pos?.ad && <><br /><small>{x.pos.ad}</small></>}</td>
                  <td>{'engel' in p ? '' : <>{p.tur === 'kasa' ? 'Kasa fişi' : 'Banka fişi'}<br /><small>{hesap[p.anahtar]?.adi ?? ''}</small></>}</td>
                  <td className="sag">{x.yontem === 'iade' ? '−' : ''}{tl(x.tutar)}</td>
                  <td>{g?.durum === 'gitti' ? <b className="k-yesil-yazi">✓ Fiş {g.fisno}{g.mesaj ? ` · ${g.mesaj}` : ''}</b>
                    : bakilmali(g) ? <><span className="k-kirmizi-yazi">Arniva'da KT-T{x.id} belge numarasıyla bakın.</span> <button className="baglanti" disabled={!!is} onClick={() => arnivadaYok(x)}>Arniva'da Yok</button></>
                    : n ? n : g?.durum === 'hata' ? <span className="k-kirmizi-yazi">Hata: {g.mesaj}</span> : 'Hazır'}</td>
                </tr>
              })}
            </tbody></table>
          </>}
        </div>
        <footer>
          <span className="bosluk">{is || (veri && `${gidecek.length} tahsilat gönderilmeye hazır · ${tl(topla(gidecek))}`)}</span>
          <button className="k-btn beyaz" disabled={!!is} onClick={() => kapat(degisti)}>Kapat</button>
          <button className="k-btn yesil" disabled={!tahsilatVar || !gidecek.length || !!is} onClick={gonder}>Arniva'ya Gönder</button>
        </footer>
      </div>
    </div>
  )
}
