import { useEffect, useRef, useState } from 'react'
import { adSoyad, tarih } from '../lib/format'
import { bankaUyar } from '../lib/bankaUyari'
import { dkSonra, gecmis, gunAdi, gunEkle, iki, para } from '../lib/ileriSaat'
import { useIleriListe } from '../lib/ileriListe'
import IleriListe, { IleriCerceve, ileriSutun } from './IleriListe'
import type { SiparisDurumu } from '../lib/useSiparis'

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
export default function IleriPencere({ s, kapat, adresSor }: { s: SiparisDurumu; kapat: () => void; adresSor: () => void }) {
  const { musteri, adres } = s
  const [sekme, setSekme] = useState<'yeni' | 'bekleyen'>(musteri ? 'yeni' : 'bekleyen')
  const [ilk] = useState(() => s.ileri || dkSonra(60))
  const [gun, setGun] = useState(ilk.slice(0, 10))
  const [saati, setSaati] = useState(ilk.slice(11, 16))
  const [yazi, setYazi] = useState<string | null>(null) // saat kutusuna yazılan, daha işlenmedi
  const [oto, setOto] = useState(!s.ileriElle)
  const { liste } = useIleriListe()
  const [hata, setHata] = useState('')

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
    // Banka Sipariş Al'da seçilir: saat saklanır, pencere kapanır, uyarıdan sonra banka kutusu seçili gelir
    if (s.bankaEksik) { s.setIleri(secilen); s.setIleriElle(!oto); bankaUyar(kapat); return }
    if (await s.ileriKaydet(secilen, !oto)) kapat()
  }

  const telefon = [...(musteri?.telefonlar ?? [])].sort((a, b) => Number(b.numara === s.arayan) - Number(a.numara === s.arayan) || Number(b.ana) - Number(a.ana))[0]?.numara
  const plasiyer = s.plasiyerler.find((p) => p.id === s.plasiyerId)?.ad
  const semt = s.semtler.find((x) => x.id === s.yer.semt)?.ad
  const uyari = hata || (s.kayit.durum === 'hata' ? s.kayit.mesaj : '')

  return (
    <IleriCerceve baslik="İleri Tarihli Sipariş" kapat={kapat} mesgul={bekle} sutun={sekme === 'bekleyen' && liste && liste.length > 1 ? ileriSutun(liste.length) : undefined} alt={<>
        {uyari && sekme === 'yeni' && <div className="it-hata" role="alert">{uyari}</div>}
        <footer>
          <button className="it-vazgec" onClick={kapat} disabled={bekle}>{sekme === 'yeni' && musteri ? 'Vazgeç' : 'Kapat'}</button>
          {sekme === 'yeni' && musteri && <button className="it-kaydet" disabled={bekle} onClick={() => void kaydet()}>{bekle ? 'Kaydediliyor…' : bosSepet ? 'Saati Ayarla' : oto ? 'Otomatik Gönderilecek Kaydet' : 'Kaydet'}</button>}
        </footer>
    </>}>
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

          {sekme === 'bekleyen' && <IleriListe />}
    </IleriCerceve>
  )
}
