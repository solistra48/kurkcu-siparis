import { useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { bankaBos, bankaUyar } from '../lib/bankaUyari'
import { adSoyad, hataMetni, tarih, tl, buyuk } from '../lib/format'
import { BELGE, DURUM, depoBul, tutar, type Ham, type Plasiyer } from '../lib/siparisDuzen'
import type { Fiyat } from '../lib/useSiparis'
import FisStokAra from './FisStokAra'
import { AdetKutusu, FiyatKutusu } from './SepetKutulari'
import '../pages/klasik.css'

// Siparişin ürünleri sade liste: adet, ürün, tutar; birden çok alınmışsa birim fiyatı da yazılır
function Detay({ x }: { x: Ham }) {
  return <div className="k-icerik">
    {x.satirlar.length > 0 && <table><tbody>
      {x.satirlar.map((s) => <tr key={s.id}><td className="ki-adet">{Number(s.adet).toLocaleString('tr-TR')} ×</td><td className="ki-urun">{s.urun?.ad}</td><td className="ki-birim">{Number(s.adet) !== 1 && `tanesi ${tl(s.birim_fiyat)}`}</td><td className="ki-tutar">{tl(Number(s.adet) * Number(s.birim_fiyat))}</td></tr>)}
      {x.satirlar.length > 1 && <tr className="ki-toplam"><td /><td className="ki-urun">Toplam</td><td /><td className="ki-tutar">{tl(tutar(x))}</td></tr>}
    </tbody></table>}
    {x.satis_grubu && <p>Mağaza satışı: {x.satis_grubu.ad}</p>}
    {x.notlar && <p className="ki-notu"><b>Not:</b> {x.notlar}</p>}
    {!x.satirlar.length && !x.notlar && 'Siparişte ürün yok.'}
  </div>
}

type DSatir = { urun_id: number; kod: string | null; ad: string; adet: number; fiyat: number; liste: number; elle: boolean; degisti: boolean }

// Teslim edilmiş siparişte yalnız birim fiyat değişir; stok ve alınan ödeme yerinde kalır, fark müşterinin hesabına yansır
function FiyatDuzelt({ x, yeni, yaz }: { x: Ham; yeni: Record<number, number>; yaz: (id: number, n: number | null) => void }) {
  const toplam = x.satirlar.reduce((t, s) => t + Number(s.adet) * (yeni[s.id] ?? Number(s.birim_fiyat)), 0), fark = Math.round((toplam - tutar(x)) * 100) / 100
  const cari = x.odeme_durumu === 'cari', gitti = x.arniva.some((a) => a.durum === 'gitti')
  return <>
    <table className="k-tablo sol">
      <thead><tr><th>Stok Adı</th><th>Miktar</th><th>Birim Fiyat</th><th>Tutar</th></tr></thead>
      <tbody>{x.satirlar.map((s) => { const eski = Number(s.birim_fiyat), f = yeni[s.id] ?? eski, ad = s.urun?.ad ?? ''
        return <tr key={s.id}><td>{ad}</td><td>{Number(s.adet).toLocaleString('tr-TR')}</td>
          <td>{s.degisim_fiyat != null ? 'Arızalı değişim' : eski < 0 ? tl(eski) : <FiyatKutusu ad={ad} fiyat={f} listeFiyati={eski} elle={f !== eski} yaz={(n) => yaz(s.id, n)} />}</td><td><b>{tl(Number(s.adet) * f)}</b></td></tr> })}</tbody>
    </table>
    <div className="k-duzenle-toplam"><span>{fark !== 0 ? `Eski tutar ${tl(tutar(x))}` : ''}</span><b>Toplam: {tl(toplam)}</b></div>
    {fark !== 0 && <div className="uyari turuncu">{cari ? `Müşterinin borcu ${tl(Math.abs(fark))} ${fark > 0 ? 'artar' : 'azalır'}.` : `Teslimde alınan ödeme değişmez; ${tl(Math.abs(fark))} fark müşterinin hesabına ${fark > 0 ? 'borç' : 'alacak'} yazılır. Alınan para da farklıysa Tahsilat Yönetimi'nden onu da düzeltin.`}{gitti && ' Bu sipariş Arniva’ya gönderilmiş, oradaki tutar değişmez; Arniva’da da düzeltin.'}</div>}
  </>
}

export default function SiparisDuzenle({ x, plasiyerler, kapat, kaydedildi }: { x: Ham; plasiyerler: Plasiyer[]; kapat: () => void; kaydedildi: (mesaj?: string) => void }) {
  const [plasiyer, setPlasiyer] = useState<number | ''>(x.plasiyer_id ?? '')
  const [belge, setBelge] = useState(x.belge_tipi)
  const [depo, setDepo] = useState<number | ''>(x.depo_id ?? '')
  const [depolar, setDepolar] = useState<{ id: number; ad: string; tur: string }[]>([])
  useEffect(() => { sb.from('depo').select('id, ad, tur').eq('aktif', true).order('ad').then(({ data }) => setDepolar((data ?? []).filter((d) => d.tur !== 'arac' || d.id === x.depo_id))) }, [x.depo_id])
  // Depo plasiyerinkiyse plasiyerle birlikte değişir; elle seçilmişse kalır
  const ilkDepo = (p: number | '') => depoBul(plasiyerler, p)
  const plasiyerSec = (p: number | '') => { if (depo === '' || depo === ilkDepo(plasiyer)) { const d = ilkDepo(p); setDepo(Number.isFinite(d) ? d : '') } setPlasiyer(p) }
  const [notu, setNotu] = useState(x.notlar ?? '')
  const [fiyatlar, setFiyatlar] = useState<Fiyat[]>([])
  const [satirlar, setSatirlar] = useState<DSatir[]>(() => {
    const m = new Map<number, DSatir>()
    for (const s of x.satirlar) {
      const o = m.get(s.urun_id)
      if (o) o.adet += Number(s.adet); else m.set(s.urun_id, { urun_id: s.urun_id, kod: s.urun?.kod ?? null, ad: s.urun?.ad ?? '', adet: Number(s.adet), fiyat: Number(s.birim_fiyat), liste: Number(s.birim_fiyat), elle: false, degisti: false })
    }
    return [...m.values()]
  })
  const [ilk] = useState(() => JSON.stringify(satirlar.map((s) => [s.urun_id, s.adet, s.fiyat])))
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const [yeniFiyat, setYeniFiyat] = useState<Record<number, number>>({}) // teslim edilmiş siparişte satır no → yeni fiyat
  const iptalMi = x.durum === 'iptal'
  // İptal edilen ya da yanlışlıkla teslim edilen sipariş burada yeniden "Yeni Sipariş" yapılır; teslim edilmişse ödeme silinir, ürünler depoya döner; plasiyere bildirim gider
  const [yeniye, setYeniye] = useState(false)
  // Ödeme tipi: '' henüz belli değil, plasiyer teslimde seçer
  const ilkOdeme = x.odeme_durumu === 'cari' ? 'cari' : x.avans && x.durum !== 'teslim' ? 'avans' : x.odeme_yontemi ?? '', ilkPos = x.pos_id ?? ''
  const [odeme, setOdeme] = useState(ilkOdeme)
  const [pos, setPos] = useState<number | ''>(ilkPos)
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  useEffect(() => { sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data, error }) => { if (error) hataKaydet(error); else setPoslar(data ?? []) }) }, [])
  const cariOlur = !!x.musteri?.cari_verilir
  const bankali = odeme === 'kart' || odeme === 'havale'
  const odemeDegisti = odeme !== ilkOdeme || (bankali && pos !== ilkPos)
  const yeniyeSec = (v: boolean) => { setHata(''); setYeniye(v); setOdeme(v && x.avans ? 'avans' : v && ilkOdeme === 'cari' && !cariOlur ? '' : ilkOdeme); setPos(ilkPos) }
  const bitti = (x.durum === 'teslim' || iptalMi) && !yeniye
  const fiyatli = x.durum === 'teslim' && !yeniye && x.tip !== 'ariza'
  const urunlu = !bitti && x.tip !== 'ariza'
  const secenek: Plasiyer[] = x.plasiyer_id && !plasiyerler.some((p) => p.id === x.plasiyer_id) ? [{ id: x.plasiyer_id, ad: x.plasiyer?.ad ?? '' }, ...plasiyerler] : plasiyerler

  useEffect(() => {
    if (!urunlu || !x.musteri_id) return
    sb.rpc('musteri_fiyatlari', { p_musteri: x.musteri_id }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
      const l = (data ?? []) as Fiyat[]
      setFiyatlar(l)
      // Liste fiyatı bugünkü fiyattır; siparişteki fiyat farklıysa turuncu görünür ama kendiliğinden değişmez
      setSatirlar((y) => y.map((s) => { const f = l.find((z) => z.urun_id === s.urun_id); return f ? { ...s, liste: Number(f.fiyat), elle: s.fiyat !== Number(f.fiyat) } : s }))
    })
  }, [urunlu, x.musteri_id])

  const adetYaz = (id: number, n: number) => { setHata(''); setSatirlar((l) => (n > 0 ? l.map((s) => (s.urun_id === id ? { ...s, adet: n } : s)) : l.filter((s) => s.urun_id !== id))) }
  const fiyatYaz = (id: number, n: number | null) => setSatirlar((l) => l.map((s) => (s.urun_id === id ? { ...s, fiyat: n ?? s.liste, elle: n != null && n !== s.liste, degisti: true } : s)))
  // Arama depo fişindeki gibidir: Enter ürünü ekler, miktara geçer; miktarda Enter yeniden aramaya döner. "Değiştir" denmişse o satırın yerine geçer
  const stoklar = useMemo(() => fiyatlar.map((f) => ({ ...f, id: f.urun_id, kod: (f as Fiyat & { kod?: string | null }).kod ?? null })), [fiyatlar])
  const arama = useRef<HTMLInputElement>(null), odak = useRef<string | null>(null)
  const [degisecek, setDegisecek] = useState<DSatir | null>(null)
  useEffect(() => { if (odak.current) { const k = odak.current; odak.current = null; document.querySelector<HTMLInputElement>(`.k-duzenle input[aria-label="${CSS.escape(k)} miktarı"]`)?.focus() } })
  const ekle = (f: (typeof stoklar)[number]) => {
    const yeni = (adet: number): DSatir => ({ urun_id: f.id, kod: f.kod, ad: f.ad, adet, fiyat: Number(f.fiyat), liste: Number(f.fiyat), elle: false, degisti: false })
    setHata(''); odak.current = f.ad
    if (degisecek && degisecek.urun_id !== f.id) {
      setSatirlar((l) => l.some((s) => s.urun_id === f.id) ? l.filter((s) => s.urun_id !== degisecek.urun_id).map((s) => (s.urun_id === f.id ? { ...s, adet: s.adet + degisecek.adet } : s)) : l.map((s) => (s.urun_id === degisecek.urun_id ? yeni(s.adet) : s)))
    } else setSatirlar((l) => (l.some((s) => s.urun_id === f.id) ? l : [...l, yeni(1)]))
    setDegisecek(null)
  }
  const yeniTutar = satirlar.reduce((t, s) => t + s.adet * s.fiyat, 0)
  const urunDegisti = urunlu && JSON.stringify(satirlar.map((s) => [s.urun_id, s.adet, s.fiyat])) !== ilk

  const kaydet = async () => {
    if (urunDegisti && !satirlar.length) return setHata('Siparişte en az bir ürün kalmalı. Siparişi kapatmak için sipariş iptal düğmesini kullanın.')
    if (urunlu && odemeDegisti && odeme === 'havale' && !pos) return bankaUyar()
    setBekle(true); setHata('')
    if (yeniye && !iptalMi && x.plasiyer_id && x.teslim_zamani) {
      const g = new Date(+new Date(x.teslim_zamani) + 3 * 3600e3).toISOString().slice(0, 10)
      const { data } = await sb.from('hesap_teslim').select('id').eq('plasiyer_id', x.plasiyer_id).eq('gun', g).limit(1)
      if (data?.length && !confirm(`${x.plasiyer?.ad ?? 'Plasiyer'} ${tarih(x.teslim_zamani)} hesabını vermiş. Bu siparişin ödemesi silinince o hesapta fark çıkar.\n\nYine de yeni siparişe çevrilsin mi?`)) { setBekle(false); return }
    }
    if (fiyatli && Object.keys(yeniFiyat).length) {
      const { error } = await sb.rpc('siparis_fiyat_duzelt', { p_siparis: x.id, p_diger: { belge_tipi: belge, notlar: notu.trim() },
        p_fiyatlar: x.satirlar.filter((s) => s.id in yeniFiyat).map((s) => ({ satir_id: s.id, eski: s.birim_fiyat, yeni: yeniFiyat[s.id] })) })
      setBekle(false)
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else kaydedildi(`Fiş ${x.fis_no} fiyatı değişti.`)
      return
    }
    const { error } = await sb.rpc('siparis_duzenle', { p_id: x.id, p: {
      ...(yeniye ? { durum: 'yeni', onceki: x.durum } : {}),
      belge_tipi: belge, notlar: notu.trim(),
      ...(!bitti && plasiyer !== (x.plasiyer_id ?? '') ? { plasiyer_id: plasiyer || null } : {}),
      ...(!bitti && depo && (depo !== x.depo_id || plasiyer !== (x.plasiyer_id ?? '')) ? { depo_id: depo } : {}),
      ...(urunlu && (odemeDegisti || yeniye) ? { odeme_durumu: odeme === 'cari' ? 'cari' : 'tahsil_edilecek', odeme_yontemi: odeme === 'cari' ? '' : odeme, pos_id: bankali ? pos : '' } : {}),
      ...(urunDegisti ? { satirlar: satirlar.map((s) => ({ urun_id: s.urun_id, adet: s.adet, ...(s.degisti ? { fiyat: s.fiyat } : {}) })) } : {}),
    } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else kaydedildi(yeniye ? `Fiş ${x.fis_no} yeni siparişe çevrildi.` : undefined)
  }
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere k-duzenle" role="dialog" aria-label="Sipariş düzenleme" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18 }}>Sipariş Düzenleme · Fiş {x.fis_no}</h2>
        <b>{adSoyad(x.musteri ?? {})}</b>
        <div className="k-duzenle-ust">
          <label className="alan">DURUM<select className="giris-kutu" disabled={!iptalMi && (x.durum !== 'teslim' || x.tip === 'ariza')} value={yeniye ? 'yeni' : x.durum} onChange={(e) => yeniyeSec(e.target.value === 'yeni')}>{(x.durum === 'teslim' || iptalMi ? [x.durum, 'yeni'] : [x.durum]).map((d) => <option key={d} value={d}>{DURUM[d] ?? d}</option>)}</select></label>
          <label className="alan">PLASİYER<select className="giris-kutu" disabled={bitti} value={plasiyer} onChange={(e) => plasiyerSec(Number(e.target.value) || '')}><option value="">Atanmamış</option>{secenek.map((p) => <option key={p.id} value={p.id}>{buyuk(p.ad)}</option>)}</select></label>
          <label className="alan">DEPO<select className="giris-kutu" disabled={bitti} value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')}><option value="">—</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
          <label className="alan">BELGE TİPİ<select className="giris-kutu" value={belge} onChange={(e) => setBelge(e.target.value)}>{Object.entries(BELGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {x.tip !== 'ariza' && <label className="alan">ÖDEME TİPİ<select className="giris-kutu" disabled={!urunlu} value={odeme} onChange={(e) => { setHata(''); setOdeme(e.target.value) }}>
            <option value="">{bitti ? '—' : 'Teslimde Belli Olacak'}</option><option value="nakit">Nakit</option><option value="kart">Kredi Kartı</option><option value="havale">Banka</option><option value="avans">Avans (Fatura İster)</option>
            <option value="cari" disabled={!cariOlur && x.odeme_durumu !== 'cari'}>Cari{cariOlur ? '' : ' (Verilmez)'}</option></select></label>}
          {urunlu && bankali && <label className="alan">BANKA<select className="giris-kutu" value={pos} onChange={(e) => setPos(Number(e.target.value) || '')} {...(odeme === 'havale' ? bankaBos(pos) : {})}>
            <option value="">{odeme === 'kart' ? 'Teslimde Belli Olacak' : 'Banka Seçin'}</option>{poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>}
        </div>
        {yeniye && iptalMi && <div className="uyari turuncu">Kaydedince sipariş yeniden bekleyenlere düşer{plasiyer ? ' ve plasiyere bildirim gider (ileri tarihliyse saati gelince)' : '. Plasiyer seçilmemiş, kimseye bildirim gitmez'}.</div>}
        {yeniye && !iptalMi && <div className="uyari turuncu">Kaydedince teslimde alınan ödeme (onaylanmış olsa da) silinir, ürünler depoya döner, sipariş yeniden bekleyenlere düşer{plasiyer ? ' ve plasiyere bildirim gider' : ''}.</div>}
        {!urunlu ? <>
          {fiyatli ? <FiyatDuzelt x={x} yeni={yeniFiyat} yaz={(id, n) => { setHata(''); setYeniFiyat((o) => { const y = { ...o }; if (n == null) delete y[id]; else y[id] = n; return y }) }} /> : <Detay x={{ ...x, notlar: null }} />}
          {iptalMi && !yeniye && <div className="uyari turuncu">Bu sipariş iptal edilmiş. Yeniden gönderilecekse yeni siparişe çevirin. <button type="button" className="dugme" style={{ display: 'block', marginTop: 8 }} onClick={() => yeniyeSec(true)}>Yeni Siparişe Çevir</button></div>}
          {x.durum === 'teslim' && x.tip !== 'ariza' && <div className="uyari turuncu">Teslim edilmiş siparişin yalnız fiyatı değişir. Ürünü, plasiyeri ve ödeme tipi değişmez, çünkü stoğu ve parası yazıldı. Yanlışlıkla teslim edildiyse ya da ürünü yanlışsa yeni siparişe çevirip burada düzeltin. <button type="button" className="dugme" style={{ display: 'block', marginTop: 8 }} onClick={() => yeniyeSec(true)}>Yeni Siparişe Çevir</button></div>}
        </> : <>
          {degisecek && <div className="uyari turuncu" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span><b>{degisecek.ad}</b> yerine gelecek ürünü seçin.</span><button className="dugme" style={{ marginLeft: 'auto' }} onClick={() => setDegisecek(null)}>Vazgeç</button></div>}
          <FisStokAra kutu={arama} urunler={stoklar} ekli={satirlar.map((s) => s.urun_id)} sec={ekle} yazi={(u, e) => `${e ? '✓ ' : ''}${tl(u.fiyat)}`} />
          <table className="k-tablo sol">
            <thead><tr><th>Stok Adı</th><th>Miktar</th><th>Birim Fiyat</th><th>Tutar</th><th /></tr></thead>
            <tbody>
              {satirlar.map((s) => <tr key={s.urun_id} className={degisecek?.urun_id === s.urun_id ? 'secili' : ''} onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('.adet-kutusu input')) { e.preventDefault(); arama.current?.focus() } }}>
                <td>{s.ad}</td><td><AdetKutusu ad={s.ad} adet={s.adet} yaz={(n) => adetYaz(s.urun_id, n)} /></td>
                <td><FiyatKutusu ad={s.ad} fiyat={s.fiyat} listeFiyati={s.liste} elle={s.elle} yaz={(n) => fiyatYaz(s.urun_id, n)} /></td>
                <td><b>{tl(s.adet * s.fiyat)}</b></td><td style={{ whiteSpace: 'nowrap' }}><button className="k-btn mavi" style={{ padding: '4px 10px', marginRight: 6 }} aria-label={`${s.ad} değiştir`} onClick={() => { setDegisecek(s); arama.current?.focus() }}>Değiştir</button><button className="k-btn kirmizi" style={{ padding: '4px 10px' }} aria-label={`${s.ad} sil`} onClick={() => adetYaz(s.urun_id, 0)}>Sil</button></td>
              </tr>)}
              {!satirlar.length && <tr><td colSpan={5} style={{ padding: 14, textAlign: 'center' }}>Ürün kalmadı. Stok Ara'dan ürün ekleyin.</td></tr>}
            </tbody>
          </table>
          <div className="k-duzenle-toplam"><span>{urunDegisti && yeniTutar !== tutar(x) ? `Eski tutar ${tl(tutar(x))}` : ''}</span><b>Toplam: {tl(yeniTutar)}</b></div>
        </>}
        <label className="alan">NOT<textarea className="giris-kutu" rows={2} value={notu} onChange={(e) => setNotu(e.target.value)} /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </div>
    </div>
  )
}
