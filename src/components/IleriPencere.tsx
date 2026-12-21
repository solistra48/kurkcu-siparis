import { useCallback, useEffect, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, saat, tarih } from '../lib/format'
import type { SiparisDurumu } from '../lib/useSiparis'
import './ileri.css'

type Kayit = {
  id: number; fis_no: number; ileri_tarih: string; ileri_otomatik: boolean; mola_bekliyor: boolean; notlar: string | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null } | null; plasiyer: { ad: string } | null
  satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[]
}
const iki = (n: number) => String(n).padStart(2, '0')
const gunYaz = (d: Date) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`
const yerel = (d: Date) => `${gunYaz(d)}T${iki(d.getHours())}:${iki(d.getMinutes())}`
const dkSonra = (dk: number) => yerel(new Date(Date.now() + dk * 60_000))
const gunEkle = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return gunYaz(d) }
const gunAdi = (z: string) => new Date(z).toLocaleDateString('tr-TR', { weekday: 'long' })
const para = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const gecmis = (v: string) => !(new Date(v).getTime() > Date.now())
// "2022" → 20:22, "930" → 09:30, "9" → 09:00, "13:37" → 13:37; olmayan saat → null
const saatOku = (v: string) => {
  const p = v.trim().match(/^(\d{1,2})\s*[:.,\s]\s*(\d{1,2})$/), d = v.replace(/\D/g, '')
  if (!p && (!/^\s*\d{1,4}\s*$/.test(v))) return null
  const [s, dk] = p ? [Number(p[1]), Number(p[2])] : d.length <= 2 ? [Number(d), 0] : [Number(d.slice(0, -2)), Number(d.slice(-2))]
  return s < 24 && dk < 60 ? `${iki(s)}:${iki(dk)}` : null
}

// Döner seçici: fare tekerleği, sürükleme, tıklama ya da ok tuşları
function Tekerlek({ ad, deger, adim, son, sec }: { ad: string; deger: number; adim: number; son: number; sec: (n: number) => void }) {
  const kutu = useRef<HTMLDivElement>(null)
  const orta = Math.floor(deger / adim) * adim
  const kaydir = (n: number) => sec((((orta + n * adim) % son) + son) % son)
  const kaydirSon = useRef(kaydir); kaydirSon.current = kaydir
  useEffect(() => {
    const k = kutu.current!
    let birikim = 0, y: number | null = null
    const ilerle = (d: number, esik: number) => { birikim += d; const n = Math.trunc(birikim / esik); if (n) { birikim -= n * esik; kaydirSon.current(n) } }
    const teker = (e: WheelEvent) => { e.preventDefault(); if (e.deltaMode) kaydirSon.current(Math.sign(e.deltaY)); else ilerle(Math.max(-40, Math.min(40, e.deltaY)), 40) }
    const bas = (e: PointerEvent) => { y = e.clientY; birikim = 0 }
    const cek = (e: PointerEvent) => { if (y != null) { ilerle(y - e.clientY, 36); y = e.clientY } }
    const birak = () => { y = null }
    k.addEventListener('wheel', teker, { passive: false }); k.addEventListener('pointerdown', bas)
    addEventListener('pointermove', cek); addEventListener('pointerup', birak); addEventListener('pointercancel', birak)
    return () => { k.removeEventListener('wheel', teker); k.removeEventListener('pointerdown', bas); removeEventListener('pointermove', cek); removeEventListener('pointerup', birak); removeEventListener('pointercancel', birak) }
  }, [])
  return (
    <div ref={kutu} className="it-teker" role="spinbutton" tabIndex={0} aria-label={ad} aria-valuenow={deger} aria-valuemin={0} aria-valuemax={son - 1}
      onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); kaydir(e.key === 'ArrowDown' ? 1 : -1) } }}>
      {[-2, -1, 0, 1, 2].map((n) => <span key={n} className={`u${Math.abs(n)}`} onClick={() => kaydir(n)}>{iki((((orta + n * adim) % son) + son) % son)}</span>)}
    </div>
  )
}

// "Yeni sipariş": ekrandaki siparişin açılacağı gün ve saat seçilip kaydedilir. "Bekleyenler": saati gelmemiş siparişler.
export default function IleriPencere({ s, kapat, adresSor, degisti }: { s: SiparisDurumu; kapat: () => void; adresSor: () => void; degisti: () => void }) {
  const { musteri, adres } = s
  const [sekme, setSekme] = useState<'yeni' | 'bekleyen'>(musteri ? 'yeni' : 'bekleyen')
  const [ilk] = useState(() => s.ileri || dkSonra(60))
  const [gun, setGun] = useState(ilk.slice(0, 10))
  const [saati, setSaati] = useState(ilk.slice(11, 16))
  const [yazi, setYazi] = useState<string | null>(null) // saat kutusuna yazılan, daha işlenmedi
  const [oto, setOto] = useState(!s.ileriElle)
  const [liste, setListe] = useState<Kayit[] | null>(null)
  const [duzen, setDuzen] = useState<{ id: number; v: string } | null>(null)
  const [hata, setHata] = useState('')
  const kapatSon = useRef(kapat); kapatSon.current = kapat
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); kapatSon.current() } }
    addEventListener('keydown', t, true); return () => removeEventListener('keydown', t, true)
  }, [])
  const yukle = useCallback(() => {
    sb.from('siparis').select('id, fis_no, ileri_tarih, ileri_otomatik, mola_bekliyor, notlar, musteri:musteri_id(ad, soyad, unvan), plasiyer:plasiyer_id(ad), satirlar:siparis_satir(adet, birim_fiyat, urun:urun_id(ad))')
      .eq('ileri_bekliyor', true).in('durum', ['yeni']).order('ileri_tarih').then(({ data, error }) => {
        if (error) { hataKaydet(error); setHata(hataMetni(error)); setListe([]) } else setListe((data ?? []) as unknown as Kayit[])
      })
  }, [])
  useEffect(yukle, [yukle])

  const okunan = yazi === null ? saati : saatOku(yazi)
  const secilen = gun && okunan ? `${gun}T${okunan}` : ''
  const [sa, dk] = (okunan ?? saati).split(':').map(Number)
  const saatSec = (v: string) => { setYazi(null); setSaati(v); setHata('') }
  const gunSec = (v: string) => { setGun(v); setHata('') }
  const bosSepet = !s.satirlar.length, bekle = s.kayit.durum === 'kaydediliyor'
  const kaydet = async () => {
    if (!secilen) return setHata('Geçerli bir gün ve saat yazın.')
    if (gecmis(secilen)) return setHata('Seçtiğiniz saat geçmiş. Şu andan sonraki bir saat seçin.')
    setHata('')
    if (bosSepet || s.adresSor) { s.setIleri(secilen); s.setIleriElle(!oto); kapat(); if (s.adresSor) adresSor(); return }
    if (await s.ileriKaydet(secilen, !oto)) kapat()
  }

  const guncelle = async (k: Kayit, alan: Record<string, unknown>) => {
    setHata('')
    const { error } = await sb.from('siparis').update(alan).eq('id', k.id)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setDuzen(null); yukle(); degisti()
  }
  const gonder = async (k: Kayit) => {
    setHata('')
    const { error } = await sb.rpc('ileri_siparis_gonder', { p_siparis: k.id })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    yukle(); degisti()
  }
  const tarihKaydet = (k: Kayit) => {
    if (!duzen?.v || gecmis(duzen.v)) return setHata('Şu andan sonraki bir gün ve saat seçin.')
    void guncelle(k, { ileri_tarih: new Date(duzen.v).toISOString() })
  }
  const telefon = [...(musteri?.telefonlar ?? [])].sort((a, b) => Number(b.numara === s.arayan) - Number(a.numara === s.arayan) || Number(b.ana) - Number(a.ana))[0]?.numara
  const plasiyer = s.plasiyerler.find((p) => p.id === s.plasiyerId)?.ad
  const semt = s.semtler.find((x) => x.id === s.yer.semt)?.ad
  const uyari = hata || (s.kayit.durum === 'hata' ? s.kayit.mesaj : '')

  return (
    <div className="pencere-arka" onPointerDown={(e) => { if (e.target === e.currentTarget && !bekle) kapat() }}>
      <div className="it" role="dialog" aria-label="İleri Tarihli Sipariş">
        <header><h2><span>⏰</span> İleri Tarihli Sipariş</h2><button onClick={kapat} disabled={bekle} aria-label="Kapat">×</button></header>
        <div className="it-govde">
          <div className="it-sekme" role="tablist">
            <button role="tab" aria-selected={sekme === 'yeni'} onClick={() => { setHata(''); setSekme('yeni') }}>Yeni sipariş</button>
            <button role="tab" aria-selected={sekme === 'bekleyen'} onClick={() => { setHata(''); setSekme('bekleyen') }}>Bekleyenler{!!liste?.length && <i>{liste.length}</i>}</button>
          </div>

          {sekme === 'yeni' && !musteri && <p className="it-bos">Yeni bir siparişi ileri tarihe almak için önce müşteriyi açın.</p>}
          {sekme === 'yeni' && musteri && <>
            <section className="it-ozet">
              <div className="it-ad"><b>{adSoyad(musteri)}</b> {telefon}</div>
              <div className="it-adres">{s.adresSor ? 'Adres daha seçilmedi' : s.adresYazi?.metin ?? adres?.metin}</div>
              {s.satirlar.map(({ f, adet }) => <div key={f.urun_id} className="it-urun"><b>{adet} x</b><span>{f.ad}</span><span>{para(Number(f.fiyat) * adet)}</span></div>)}
              {bosSepet ? <div className="it-adres">Sepette ürün yok. Saati ayarlayıp ürünleri sonra da ekleyebilirsiniz.</div> : <div className="it-toplam">Toplam: {para(s.toplam)}</div>}
              <div className="it-bilgi">Semt: <b>{semt ?? '—'}</b> · Plasiyer: {plasiyer ? <b>{plasiyer.toLocaleUpperCase('tr-TR')}</b> : <b className="yok">SEÇİLMEDİ</b>} · Durum: <b>{s.odeme === 'cari' ? 'Cari' : 'Tahsil Edilecek'}</b></div>
              <div className="it-not"><span>📝</span> {s.notlar.trim() && `${s.notlar.trim()} · `}BAKİYE : {s.bakiye == null ? '—' : para(s.bakiye)}</div>
            </section>

            <h3>Ne zaman açılsın?</h3>
            <div className="it-zaman">
              <div className="it-sol">
                <small>Gün</small>
                <div className="it-sira">
                  {(['Bugün', 'Yarın', 'Öbür gün'] as const).map((ad, n) => <button key={ad} className={`it-hap ${gun === gunEkle(n) ? 'acik' : ''}`} aria-pressed={gun === gunEkle(n)} onClick={() => gunSec(gunEkle(n))}>{ad}</button>)}
                  <input type="date" className="it-tarih" min={gunEkle(0)} value={gun} onChange={(e) => gunSec(e.target.value)} aria-label="Gün" />
                </div>
                <small>Hızlı</small>
                <div className="it-sira">
                  {([['+30 dk', 30], ['+1 saat', 60], ['+2 saat', 120], ['+3 saat', 180]] as const).map(([ad, n]) => <button key={ad} className="it-hap" onClick={() => { const z = dkSonra(n); setGun(z.slice(0, 10)); saatSec(z.slice(11)) }}>{ad}</button>)}
                </div>
                <small>Saati yazın (örn. 2022 → 20:22)</small>
                <input className={`it-saat ${okunan ? '' : 'hatali'}`} inputMode="numeric" maxLength={5} aria-label="Saati yazın" value={yazi ?? saati} onFocus={(e) => e.target.select()}
                  onChange={(e) => { setHata(''); setYazi(e.target.value) }} onBlur={() => { if (okunan) saatSec(okunan) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
              </div>
              <div className="it-sag">
                <div className="it-bas"><small>Saat</small><small>Dakika</small></div>
                <div className="it-cark"><Tekerlek ad="Saat" deger={sa} adim={1} son={24} sec={(n) => saatSec(`${iki(n)}:${iki(dk)}`)} /><em>:</em><Tekerlek ad="Dakika" deger={dk} adim={5} son={60} sec={(n) => saatSec(`${iki(sa)}:${iki(n)}`)} /></div>
              </div>
            </div>
            <div className="it-acilacak">{secilen ? <>Açılacak: <b>{tarih(secilen)} {okunan}</b> {gunAdi(secilen)}</> : 'Geçerli bir gün ve saat yazın'}</div>
            <label className="it-oto"><input type="checkbox" checked={oto} onChange={(e) => setOto(e.target.checked)} />
              <span><b>⚡ Otomatik gönder</b><small>{oto ? 'Zamanı gelince sipariş arka planda kendiliğinden plasiyere gönderilir, bilgisayar kapalı olsa da gider.' : 'Zamanı gelince sipariş ekranda açılır, plasiyere siz gönderirsiniz.'}</small></span></label>
          </>}

          {sekme === 'bekleyen' && <div className="it-liste">
            {!liste && <p className="it-bos">Yükleniyor…</p>}
            {liste && !liste.length && <p className="it-bos">Bekleyen ileri tarihli sipariş yok.</p>}
            {liste?.map((k) => { const ad = adSoyad(k.musteri ?? {}); return (
              <section key={k.id} className="it-ozet">
                <div className="it-kbas"><div className="it-ad"><b>{ad}</b> fiş {k.fis_no}</div><span className="it-zmn">{k.mola_bekliyor ? '🍽 Yemek molası bitince' : <><b>{tarih(k.ileri_tarih)} {saat(k.ileri_tarih)}</b> {gunAdi(k.ileri_tarih)}</>}</span></div>
                {k.satirlar.map((x, i) => <div key={i} className="it-urun"><b>{Number(x.adet)} x</b><span>{x.urun?.ad}</span><span>{para(Number(x.adet) * Number(x.birim_fiyat))}</span></div>)}
                <div className="it-bilgi">Plasiyer: {k.plasiyer ? <b>{k.plasiyer.ad.toLocaleUpperCase('tr-TR')}</b> : <b className="yok">SEÇİLMEDİ</b>} · Toplam: <b>{para(k.satirlar.reduce((t, x) => t + Number(x.adet) * Number(x.birim_fiyat), 0))}</b></div>
                {k.notlar && <div className="it-not"><span>📝</span> {k.notlar}</div>}
                <div className="it-tus">
                  {duzen?.id === k.id ? <>
                    <input type="datetime-local" className="it-tarih" aria-label="Yeni tarih" value={duzen.v} onChange={(e) => setDuzen({ id: k.id, v: e.target.value })} />
                    <button className="it-hap acik" onClick={() => tarihKaydet(k)}>Kaydet</button><button className="it-hap" onClick={() => setDuzen(null)}>Vazgeç</button>
                  </> : <>
                    {!k.mola_bekliyor && <label><input type="checkbox" checked={k.ileri_otomatik} onChange={(e) => void guncelle(k, { ileri_otomatik: e.target.checked })} /> ⚡ Otomatik gönder</label>}
                    <button className="it-hap" onClick={() => { setHata(''); setDuzen({ id: k.id, v: yerel(new Date(k.ileri_tarih)) }) }}>Tarihi değiştir</button>
                    <button className="it-hap acik" onClick={() => confirm(`${ad} siparişi hemen plasiyere gönderilsin mi?`) && void gonder(k)}>Şimdi gönder</button>
                    <button className="it-hap sil" onClick={() => confirm(`${ad} siparişi (fiş ${k.fis_no}) iptal edilsin mi?`) && void guncelle(k, { durum: 'iptal' })}>İptal</button>
                  </>}
                </div>
              </section>) })}
          </div>}
        </div>
        {uyari && <div className="it-hata" role="alert">{uyari}</div>}
        <footer>
          <button className="it-vazgec" onClick={kapat} disabled={bekle}>{sekme === 'yeni' && musteri ? 'Vazgeç' : 'Kapat'}</button>
          {sekme === 'yeni' && musteri && <button className="it-kaydet" disabled={bekle} onClick={() => void kaydet()}>{bekle ? 'Kaydediliyor…' : bosSepet ? 'Saati Ayarla' : oto ? 'Otomatik Gönderilecek Kaydet' : 'Kaydet'}</button>}
        </footer>
      </div>
    </div>
  )
}
