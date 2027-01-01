import { AVANS_NOTU } from '../lib/avans'
import { bankaBos, bankaUyar } from '../lib/bankaUyari'
import { EmanetUyari, useEmanetler } from '../components/Emanet'
import Tel from '../components/Tel'
import { AdetKutusu, FiyatKutusu } from '../components/SepetKutulari'
import IleriPencere from '../components/IleriPencere'
import { useIleriListe } from '../lib/ileriListe'
import { cep10, kodOnayla, sifreIste, useMilangaz } from '../lib/milangaz'
import MusteriPencere from '../components/MusteriPencere'
import WhatsappPencere from '../components/WhatsappPencere'
import { pencereVar, useTuslar, yaziyiBitir } from '../lib/tus'
import AdresSecPencere from '../components/AdresSecPencere'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { sb } from '../lib/supabase'
import { tl2, adSoyad, tarih, telefonGoster, telefonMu } from '../lib/format'
import { acikSemt, type AdresYazi, type SiparisDurumu, type SonUrun, type Yontem } from '../lib/useSiparis'
import { YeniMusteri } from './SiparisAl'
import { TahsilatEkle } from './TahsilatYonetimi'
import Ekstre from '../components/Ekstre'
import { AdresPencere, TelefonPencere } from '../components/MusteriIslemleri'
import { BekleyenSiparisler } from '../components/BekleyenSiparis'
import KonumPencere from '../components/KonumPencere'
import { konumAcikYap, useKonumAcik } from '../lib/konum'
import BekleyenEtiketi from '../components/BekleyenEtiketi'
import { useBekleyenSayilari } from '../lib/bekleyenSayi'
import { ArizaPencere, ARIZA_RENK } from '../components/ArizaPencere'
import './klasik.css'
import './siparis.css'

// Fiyatı bugünkünden farklıysa turuncu yazılır; sepete her zaman bugünkü fiyat girer
function SonAlis({ x, bugun }: { x: SonUrun; bugun: number }) {
  return <><td>{x.kez}</td><td title={`${tarih(x.tarih)} · ${x.adet} adet`}><b className={x.fiyat !== bugun ? 'k-son-farkli' : ''}>{tl2(x.fiyat)}</b> <small>{tarih(x.tarih)}</small></td></>
}

// MAVA'daki Sipariş Al düzeni: solda form, sağda ürün sekmeleri ve sepet, altta düğme çubukları
export default function SiparisAlKlasik({ s, aktif, serit, iptal, yeni }: { s: SiparisDurumu; aktif: boolean; serit: ReactNode; iptal?: () => void; yeni: () => void }) {
  const { musteri, adres } = s
  const bekleyenSayi = useBekleyenSayilari()
  const [vurgu, setVurgu] = useState(0) // ok tuşlarıyla gezilen müşteri
  const [urunAra, setUrunAra] = useState<string | null>(null) // null = arama kapalı
  const [sonSec, setSonSec] = useState<boolean | null>(null) // null = seçilmedi: alışı olan müşteri Son Ürünler'le açılır
  const [gruplar, setGruplar] = useState<{ id: number; ad: string }[]>([])
  const [ekstreAcik, setEkstreAcik] = useState(false)
  const [yeniAcik, setYeniAcik] = useState(false)
  const [yonetici, setYonetici] = useState(false)
  const ileriSayisi = useIleriListe().liste?.length ?? 0
  const [pencere, setPencere] = useState<'' | 'yeniAdres' | 'adresDuzenle' | 'telefon' | 'whatsapp' | 'ileri' | 'musteri' | 'tahsilat'>('')
  const [tahMesaj, setTahMesaj] = useState('')
  const [duzenlenen, setDuzenlenen] = useState<number | null>(null) // adres listesinden düzeltilen adres
  const [adresAcik, setAdresAcik] = useState(false)
  const konumAcik = useKonumAcik()
  // Birden çok adresi olan müşteri açılınca adres sorulur; seçilmeden sipariş kaydedilmez
  useEffect(() => setAdresAcik(s.adresSor), [s.adresSor, musteri?.id])
  // Ödeme "Banka" ise hangi banka olduğu seçilmeden sipariş kaydedilmez (kartta POS'u plasiyer belirler, boş kalabilir)
  const kaydet = () => { if (s.adresSor) setAdresAcik(true); else if (s.satirlar.length && s.bankaEksik) bankaUyar(); else void s.kaydet() }
  const kaydetSon = useRef(kaydet); kaydetSon.current = kaydet
  const sonSiparis = s.gecmis.find((g) => g.tip !== 'ariza' && g.satirlar.length)
  const tekrarla = () => { if (sonSiparis && (!s.satirlar.length || confirm('Sepettekiler silinip son sipariş yazılsın mı?'))) s.tekrarla(sonSiparis) }
  const tus = (f: () => void) => () => { if (musteri && !pencereVar()) f() }
  useTuslar(aktif, {
    F4: tus(() => { setUrunAra(''); setTimeout(() => document.querySelector<HTMLInputElement>('span.k-urun-ara input')?.focus(), 30) }), F6: tus(tekrarla),
    F7: tus(() => yontemSec('nakit')), F8: tus(() => yontemSec('kart')),
    F9: tus(() => yaziyiBitir(() => kaydetSon.current())), F10: tus(() => setEkstreAcik((x) => !x)),
  })
  const [islemHata, setIslemHata] = useState('')
  const [arizaAcik, setArizaAcik] = useState(false)
  const [arizaMesaj, setArizaMesaj] = useState('')
  const musteriGuncelle = async (alan: Record<string, unknown>) => {
    if (!musteri) return
    const { error } = await sb.from('musteri').update(alan).eq('id', musteri.id)
    if (error) setIslemHata(error.message); else { setIslemHata(''); s.yenile() }
  }

  useEffect(() => {
    sb.from('musteri_grubu').select('id, ad').order('id').then(({ data }) => setGruplar(data ?? []))
    sb.auth.getUser().then(({ data }) => {
      if (data.user) sb.from('personel').select('rol').eq('user_id', data.user.id).maybeSingle().then((p) => setYonetici(p.data?.rol === 'yonetici'))
    })
  }, [s.kayit.durum])

  useEffect(() => {
    if (!aktif) return
    const tus = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !pencereVar()) yaziyiBitir(() => kaydetSon.current())
      if (e.key === 'Escape' && !adresAcik && !pencere && !yeniAcik && !arizaAcik) iptal?.()
    }
    addEventListener('keydown', tus)
    return () => removeEventListener('keydown', tus)
  })

  useEffect(() => setVurgu(0), [s.sonuclar])
  useEffect(() => { setUrunAra(null); setSonSec(null); setTahMesaj('') }, [musteri?.id])
  // Sepeti dolu kutuda başka müşteri açmak girilenleri sileceği için sorulur
  const ac = (id: number) => { if (!musteri || !s.satirlar.length || confirm('Bu kutudaki sipariş silinip seçtiğiniz müşteri açılsın mı?')) void s.musteriAc(id) }
  const emanetler = useEmanetler([musteri?.id])
  const [yaziyor, setYaziyor] = useState(false)
  const aktifSon = useRef(aktif); aktifSon.current = aktif
  useEffect(() => setYaziyor(false), [musteri])
  // Müşteri açıkken arama satırında numarası ve adı durur; yazmaya başlayınca yeni arama olur
  const telGoster = !!musteri && !yaziyor
  useEffect(() => { // açılan müşterinin numarası seçili durur, yeni numara yazınca üstüne yazılır
    const k = s.aramaRef.current
    if (telGoster && k && aktifSon.current && (k === document.activeElement || document.activeElement === document.body)) { k.focus(); k.select() }
  }, [musteri, telGoster, s.aramaRef])
  const aramaTusu = (e: React.KeyboardEvent) => {
    const n = s.sonuclar.length
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (n) ac(s.sonuclar[vurgu]?.id ?? s.sonuclar[0].id); else if (!musteri || (yaziyor && !s.satirlar.length)) void s.hemenAra() }
    else if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setVurgu((v) => (v + (e.key === 'ArrowDown' ? 1 : n - 1)) % n) }
    else if (n && e.key === 'Escape') { e.stopPropagation(); s.aramayiKapat() }
  }
  // "kizilay", "sisman" gibi Türkçe harfsiz yazılan da bulunur
  const sade = (v: string) => v.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i')
  const son = new Map(s.sonUrunler.map((x) => [x.urun_id, x]))
  const sonAcik = !!musteri && !urunAra?.trim() && (sonSec ?? s.sonUrunler.length > 0)
  const urunler = sonAcik ? s.sonUrunler.flatMap((x) => s.fiyatlar.find((f) => f.urun_id === x.urun_id) ?? []) : urunAra?.trim()
    ? s.fiyatlar.filter((f) => sade(urunAra).trim().split(/\s+/).every((k) => sade(f.ad).includes(k)))
    : s.fiyatlar.filter((f) => (f.grup ?? 'Diğer') === s.sekme)
  // Adres kutuları açık müşterinin üzerinden yazılarak düzeltilir; kaydedilmemiş alan turuncu durur
  const adresKutu = (k: keyof AdresYazi, ad: string, ek?: React.InputHTMLAttributes<HTMLInputElement>) =>
    <input className={`k-kutu ${musteri ? '' : 'salt'} ${s.adresYazi?.[k] != null ? 'degisti' : ''}`} aria-label={ad} readOnly={!musteri} value={s.adresYazi?.[k] ?? adres?.[k] ?? ''} onChange={(e) => s.adresYaz(k, e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && s.adresDegisti) void s.adresKaydet(); if (e.key === 'Escape' && s.adresDegisti) { e.stopPropagation(); s.adresVazgec() } }} {...ek} />

  const kapi = adres ? [adres.apartman, adres.dis_kapi && `No ${adres.dis_kapi}`, adres.ic_kapi && `Daire ${adres.ic_kapi}`].filter(Boolean).join(' · ') : ''
  const ro = (v: string | null | undefined) => <input className="k-kutu salt" readOnly value={v ?? ''} />
  const yontemSec = (y: Yontem) => { s.setYontem(y); if (y && s.odeme === 'cari') s.setOdeme('tahsil_edilecek') }
  const durumSec = (d: string) => { s.setOdeme(d as typeof s.odeme); if (d === 'cari' && s.yontem === 'avans') s.setYontem(''); if (d !== 'cari' && !s.yontem && musteri?.fatura_ister) s.setYontem('avans') }

  // Satırda tek numara: bizi aradığı (ya da aranan) numara yeşil; isimle bulunduysa ana numarası
  const aranan = telefonMu(s.arama) ? s.arama.replace(/\D/g, '') : ''
  const araniyorMu = (n: string) => aranan.length >= 4 && n.includes(aranan)
  const telefonlar = [...(musteri?.telefonlar ?? [])].sort((a, b) => Number(araniyorMu(b.numara)) - Number(araniyorMu(a.numara)) || Number(b.ana) - Number(a.ana))
  // Milangaz SMS'i ekranda görünen numaraya gider; o sabit hatsa müşterinin ilk cep numarasına
  const mg = useMilangaz()
  const smsNo = telefonlar.map((t) => cep10(t.numara)).find(Boolean) ?? ''
  const mgBuKutu = mg && musteri?.telefonlar.some((t) => cep10(t.numara) === mg.telefon) ? mg : null
  const mgSuruyor = !!mg && !mg.bitti, dna = s.dna.trim()
  const mgOnayli = !!dna && mgBuKutu?.is === 'onay' && mgBuKutu.bitti && !mgBuKutu.hata && mgBuKutu.kod === dna
  const mgKapali = !musteri || !smsNo || mgSuruyor || mgOnayli
  const sifreAl = () => { if (!mgKapali) void sifreIste(smsNo, adSoyad(musteri), adres?.metin?.trim() ?? '') }
  const sifreOnayla = () => { if (!mgKapali && dna) void kodOnayla(smsNo, dna, adSoyad(musteri)) }
  return (
    <div className="klasik k-tam k-sade k-siparis">
      <div className="k-baslik">Sipariş Al</div>
      {serit}
      {musteri && <EmanetUyari key={musteri.id} l={emanetler[musteri.id]} ad={adSoyad(musteri)} />}

      <div className="k-govde">
        {/* SOL: form */}
        <section className="k-form">
          <div className="k-satir">
            <label>MÜŞTERİ ARA <kbd>F2</kbd></label>
            <div className="k-ic" style={{ position: 'relative' }}>
              <input ref={s.aramaRef} autoFocus className={`k-kutu ${telGoster ? 'k-ara-tel' : ''}`} value={telGoster ? telefonlar[0]?.numara ?? '' : s.arama} onFocus={(e) => e.target.select()} onMouseDown={(e) => { if (telGoster) { e.preventDefault(); e.currentTarget.focus(); e.currentTarget.select() } }} onBlur={(e) => { if (musteri && !e.target.value.trim()) setYaziyor(false) }} onChange={(e) => { setYaziyor(true); s.setGelenArama(null); s.setArama(e.target.value) }} onKeyDown={aramaTusu} aria-label="Ara" placeholder="Telefon ya da isim yazın, Enter'a basın" autoComplete="off" />
              {telGoster ? <b className="k-ara-ad" title={musteri!.mava_kodu ? `Müşteri no: ${musteri!.mava_kodu}` : undefined}>{adSoyad(musteri!)}</b> : s.araniyor && <span className="k-tur">Aranıyor…</span>}
              {telGoster && <button className="k-btn k-tah" style={{ flex: 'none' }} onClick={() => { setTahMesaj(''); setPencere('tahsilat') }} title="Bu müşteriden alınan parayı gir">+ Tahsilat Ekle</button>}
              {s.sonuclar.length > 0 && (
                <div className="k-sonuclar">
                  {s.sonuclar.map((r, i) => (
                    <button key={r.id} className={i === vurgu ? 'vurgu' : ''} ref={(e) => { if (i === vurgu) e?.scrollIntoView({ block: 'nearest' }) }} onClick={() => ac(r.id)}>
                      <b>{adSoyad(r)}</b> <span>{r.telefon}</span> <span>{r.semt}</span> <span>{r.adres}</span>
                    </button>
                  ))}
                  {s.sonuclar.length >= 30 && <p>İlk 30 müşteri gösteriliyor. Aradığınız yoksa soyadını da yazın.</p>}
                </div>
              )}
              {!musteri && !s.araniyor && s.sonuclar.length === 0 && (s.aramaHatasi
                ? <div className="k-sonuclar"><button onClick={() => void s.hemenAra()}><b>Arama yapılamadı.</b> İnternet bağlantısını kontrol edip buraya basın, yeniden arar.</button></div>
                : telefonMu(s.arama) && s.arama.replace(/\D/g, '').length < 4 ? s.arama.trim().length > 0 && <div className="k-sonuclar"><p>Telefonla aramak için en az 4 rakam yazın (son 4 rakam da olur).</p></div>
                  : s.bulunamadi && <div className="k-sonuclar"><button onClick={() => setYeniAcik(true)}>Kayıt Bulunamadı · <b>+ Yeni Müşteri Ekle</b></button></div>)}
            </div>
          </div>
          <div className="k-satir k-bolum"><label>GRUBU</label><div className="k-ic"><select className={`k-kutu ${s.geciciGrup ? 'degisti' : ''}`} aria-label="Müşteri grubu" disabled={!musteri} value={s.geciciGrup ?? musteri?.grup_id ?? ''} title="Yalnız bu siparişin fiyatlarını değiştirir. Müşterinin grubunu kalıcı değiştirmek için Müşteri Yönetimi'ni açın."
              onChange={(e) => s.setGeciciGrup(Number(e.target.value) || null)}>
              {!musteri?.grup_id && <option value=""></option>}{gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
            </select>{s.geciciGrup && <span className="etiket turuncu" style={{ flex: 'none' }}>Yalnız bu sipariş</span>}<button className="k-btn beyaz" style={{ flex: 'none' }} onClick={() => setPencere('musteri')} title="Müşteri kartı: bilgiler, özel fiyatlar, adres ve telefon">Müşteri Yönetimi</button></div></div>
          <div className="k-satir"><label>BAKİYE</label><div className="k-ic"><input className={`k-kutu salt ${s.bakiye && s.bakiye > 0 ? 'kirmizi' : ''}`} readOnly value={musteri && s.bakiye != null ? tl2(s.bakiye) : ''} /><label className={`k-onay ${musteri && !musteri.bakiye_goster ? 'kapali' : ''}`} title="Kapalıysa bu müşterinin bakiyesi plasiyerin telefonunda görünmez. Müşteride saklanır, sonraki siparişlerde de geçerlidir.">
              <input type="checkbox" disabled={!musteri} checked={musteri?.bakiye_goster ?? true} onChange={(e) => void musteriGuncelle({ bakiye_goster: e.target.checked })} />Plasiyer bakiyeyi görsün</label>{musteri && !musteri.aktif && <span className="etiket kirmizi">PASİF</span>}</div></div>
          <div className="k-satir k-bolum"><label>TELEFON</label><div className="k-ic k-teller">
            {musteri && telefonlar[0] && <span className={`k-tel ${araniyorMu(telefonlar[0].numara) ? 'arayan' : ''}`} title={araniyorMu(telefonlar[0].numara) ? 'Aradığı numara' : 'Kayıtlı numarası'}><Tel no={telefonlar[0].numara} /></span>}
            {musteri && <button className="k-btn beyaz" onClick={() => setPencere('telefon')}>+ Ekle</button>}
          </div></div>
          <div className="k-satir"><label>ADRES</label><div className="k-ic">
            {musteri && musteri.adresler.length > 1 && <button className={`k-btn k-adres-sec ${s.adresSor ? 'sor' : ''}`} title="Müşterinin adresleri" onClick={() => setAdresAcik(true)}>{s.adresSor ? `${musteri.adresler.length} Adresten Seçin` : `${adres?.tip || 'Adres'} · ${musteri.adresler.length} Adres`} ▾</button>}
            {adresKutu('metin', 'Adres')}
            {s.adresDegisti && <><button className="k-btn yesil" disabled={s.adresBekle} onClick={s.adresKaydet}>{s.adresBekle ? '…' : '✓ Adresi Kaydet'}</button><button className="k-btn beyaz" onClick={s.adresVazgec}>Vazgeç</button></>}
            <button className={`k-btn k-konum ${konumAcik ? 'acik' : ''}`} aria-pressed={konumAcik} onClick={() => konumAcikYap(!konumAcik)} title="Adresi haritada göster">📍 Konum</button>
          </div></div>
          <div className="k-satir"><label>TARİF</label><div className="k-ic">{adresKutu('tarif', 'Tarif')}</div></div>
          <div className="k-satir"><label>SEMT</label><div className="k-ic"><select className="k-kutu" aria-label="Semt" disabled={!musteri} value={s.yer.semt ?? ''} onChange={(e) => s.setYer({ semt: Number(e.target.value) || null, mahalle: null, sokak: null })}><option value=""></option>{acikSemt(s.semtler, s.yer.semt).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</select></div></div>
          {/* Adres satırı boş kalmış eski kayıtlar: bilgisi yalnız kapı/apartman alanlarında duruyor */}
          {adres && !adres.metin?.trim() && kapi && <div className="k-satir"><label>KAPI / APT.</label><div className="k-ic">{ro(kapi)}</div></div>}
          <div className="k-satir k-bolum"><label>BELGE TİPİ</label><div className="k-ic">
            <select className="k-kutu" value={s.belge} onChange={(e) => s.setBelge(e.target.value as typeof s.belge)}>
              <option value="belgesiz">Belgesiz</option><option value="yazarkasa">YazarKasa</option><option value="irsaliye">İrsaliye</option><option value="fatura">Fatura</option>
            </select>
            <label className="ara">CARİ</label>
            <select className={`k-kutu ${musteri && !musteri.cari_verilir ? 'kirmizi' : ''}`} disabled={!musteri} value={musteri ? (musteri.cari_verilir ? '1' : '0') : ''}
              onChange={(e) => confirm(e.target.value === '1' ? 'Bu müşteriye veresiye (cari) açılsın mı?' : 'Bu müşterinin veresiyesi kapatılsın mı?') && musteriGuncelle({ cari_verilir: e.target.value === '1' })}>
              {!musteri && <option value=""></option>}<option value="0">Verilmez</option><option value="1">Verilir</option>
            </select>
          </div></div>
          <div className="k-satir"><label>PLASİYER</label><div className="k-ic">
            <select className={`k-kutu ${musteri && !s.plasiyerId ? 'degisti' : ''}`} title={musteri && !s.plasiyerId ? 'Plasiyer seçilmedi: sipariş kimsenin telefonuna düşmez' : undefined} value={s.plasiyerId ?? ''} onChange={(e) => s.plasiyerSec(e.target.value)} aria-label="Plasiyer">
              <option value=""></option>{s.secilecekler.map((p) => <option key={p.id} value={p.id}>{p.ad.toLocaleUpperCase('tr-TR')}{p.depo?.length ? '' : ' · DEPOSU YOK'}{bekleyenSayi(p.id)?.adet ? ` (${bekleyenSayi(p.id)!.adet})` : ''}{s.molaBitisi(p.id) ? ` 🍽 Yemekte (${s.molaBitisi(p.id)})` : ''}</option>)}{s.digerVar && <option value="diger">Diğer Plasiyerler…</option>}
            </select>
            <BekleyenEtiketi b={bekleyenSayi(s.plasiyerId)} />
            <label className="ara">DEPO</label><select className={`k-kutu ${s.baskaDepo ? 'degisti' : ''}`} aria-label="Depo" title="Ürünün alınacağı depo. Seçmezseniz plasiyerin kendi deposu." value={s.depoId ?? ''} onChange={(e) => s.setDepoId(Number(e.target.value))}><option value=""></option>{s.depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select>
          </div></div>
          <div className="k-satir k-bolum"><label>ÖDEME <kbd>F7</kbd> <kbd>F8</kbd></label><div className="k-ic">
            <select className="k-kutu" aria-label="Ödeme şekli" value={s.yontem} onChange={(e) => yontemSec(e.target.value as Yontem)}>
              <option value=""></option><option value="nakit">Nakit (F7)</option><option value="kart">Kredi Kartı (F8)</option><option value="havale">Banka</option><option value="avans">Avans (Fatura İster)</option>
            </select>
            {(s.yontem === 'kart' || s.yontem === 'havale') && <select className={`k-kutu ${s.posId ? '' : 'degisti'}`} value={s.posId ?? ''} onChange={(e) => s.setPosId(Number(e.target.value) || null)} aria-label="Banka" {...(s.bankaEksik ? bankaBos(s.posId) : {})}>
              <option value="">Banka Seçin</option>{s.poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
            </select>}
            <label className="ara">DURUMU</label>
            <select className="k-kutu" value={s.odeme} onChange={(e) => durumSec(e.target.value)}>
              <option value="tahsil_edilecek">Tahsil Edilecek</option>
              <option value="cari" disabled={!musteri?.cari_verilir}>Cari{musteri && !musteri.cari_verilir ? ' (Verilmez)' : ''}</option>
            </select>
          </div></div>
          {s.yontem === 'avans' && <div className="k-uyari turuncu" role="status">Plasiyere uyarı çıkacak: <b>{AVANS_NOTU}</b>{musteri && !musteri.fatura_ister && <> Müşteri kartına da <b>"Fatura ister"</b> yazılacak, sonraki siparişleri kendiliğinden Avans gelecek.</>}</div>}
          <div className="k-satir"><label>NOT</label><div className="k-ic"><input className="k-kutu" value={s.notlar} onChange={(e) => s.setNotlar(e.target.value)} /></div></div>
          {s.ileri && <div className="k-satir"><label>İLERİ TARİH</label><div className="k-ic"><input className="k-kutu degisti" type="datetime-local" aria-label="İleri tarih" value={s.ileri} onChange={(e) => s.setIleri(e.target.value)} /><select className="k-kutu" style={{ maxWidth: 190 }} aria-label="Saati gelince" value={s.ileriElle ? 'elle' : 'oto'} onChange={(e) => s.setIleriElle(e.target.value === 'elle')}><option value="oto">Otomatik Gönder</option><option value="elle">Bana Pencere Aç</option></select><button className="k-btn beyaz" onClick={() => s.setIleri('')}>Kaldır</button></div></div>}
        </section>

        {/* SAĞ: ürünler ve sepet */}
        <section className="k-sag">
          <div className="k-sekmeler">
            {musteri && <button className={sonAcik ? 'acik' : ''} title="Müşterinin son siparişlerinde en sık aldığı ürünler" onClick={() => { setUrunAra(null); setSonSec(true) }}>SON ÜRÜNLER</button>}
            {s.gruplar.map((g) => <button key={g} className={s.sekme === g && !sonAcik && !urunAra?.trim() ? 'acik' : ''} onClick={() => { setUrunAra(null); setSonSec(false); s.setSekme(g) }}>{g.toLocaleUpperCase('tr-TR')}</button>)}
            {musteri && (urunAra === null
              ? <button className="k-urun-ara" onClick={() => setUrunAra('')}>🔍 ÜRÜN ARA <kbd>F4</kbd></button>
              : <span className="k-urun-ara"><input autoFocus className="k-kutu" aria-label="Ürün ara" placeholder="Ürün adı yazın" value={urunAra} onChange={(e) => setUrunAra(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && urunAra.trim() && urunler.length) { s.ekle(urunler[0].urun_id); e.currentTarget.select() } if (e.key === 'Escape') { e.stopPropagation(); setUrunAra(null) } }} />
                  <button onClick={() => setUrunAra(null)} aria-label="Ürün aramasını kapat">✕</button></span>)}
            {!musteri && <span className="k-bos">Müşteri seçince ürünler ve fiyatları gelir</span>}
          </div>
          <div className="k-tablo-kutu">
            <table className="k-tablo k-urunler">
              <thead><tr><th>ADI</th>{sonAcik && <><th>KAÇ KEZ</th><th>SON ALDIĞI FİYAT</th></>}<th>{sonAcik ? 'BUGÜNKÜ FİYATI' : 'FİYATI'}</th></tr></thead>
              <tbody>
                {urunler.map((f) => (
                  <tr key={f.urun_id} className="tikla" onClick={() => s.ekle(f.urun_id)} title="Sepete eklemek için tıklayın">
                    <td>{f.ad}</td>
                    {sonAcik && <SonAlis x={son.get(f.urun_id)!} bugun={Number(f.fiyat)} />}
                    <td>{f.kaynak !== 'normal' && <span className={`k-rozet ${f.kaynak}`}>{f.kaynak === 'ozel' ? 'özel' : 'grup'}</span>}{tl2(f.fiyat)}</td>
                  </tr>
                ))}
                {sonAcik && !urunler.length && <tr><td colSpan={4}>Bu müşterinin yeni programda alışı yok.</td></tr>}
                {musteri && urunAra?.trim() && !urunler.length && <tr><td colSpan={2}>Bu isimde ürün yok.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className={`k-sepet ${s.bekleyen.length ? 'panelli' : ''}`}>
            <table className="k-tablo sol">
              <thead><tr><th style={{ width: '46%' }}>ADI</th><th>MİKTARI</th><th>BİRİM FİYATI</th><th>TUTARI</th></tr></thead>
              <tbody>
                {s.satirlar.map(({ f, adet, listeFiyati, elle }) => (
                  <tr key={f.urun_id}>
                    <td>{f.ad}</td>
                    <td><AdetKutusu ad={f.ad} adet={adet} yaz={(n) => s.adetYaz(f.urun_id, n)} /></td>
                    <td><FiyatKutusu ad={f.ad} fiyat={Number(f.fiyat)} listeFiyati={listeFiyati} elle={elle} yaz={(n) => s.fiyatYaz(f.urun_id, n)} /></td>
                    <td><b>{tl2(Number(f.fiyat) * adet)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Müşteri tekrar aradıysa bekleyen siparişi burada; ürün eklenince sepetin altına iner */}
            {s.bekleyen.length > 0 && <BekleyenSiparisler key={musteri?.id} idler={s.bekleyen.map((b) => b.id)} arayan={s.arayan} degisti={s.yenile} />}
          </div>
          <div className="k-toplam">{sonSiparis && <button className="k-btn beyaz k-tekrar" onClick={tekrarla} title={sonSiparis.satirlar.map((x) => `${Number(x.adet)} × ${x.urun?.ad}`).join('\n')}>↻ Son Siparişi Tekrarla <kbd>F6</kbd></button>}<span>Toplam</span><b>{tl2(s.toplam)}</b></div>
        </section>
      </div>

      {musteri && s.deposuz ? <div className="k-mesaj hata" role="alert">⚠ {s.deposuz}</div> : s.kayit.durum === 'hata' && <div className="k-mesaj hata">{s.kayit.mesaj}</div>}

      <div className="k-alt">
        <div className="k-cubuk">
          <button className="k-btn kirmizi" disabled={!musteri} onClick={() => musteri && confirm(musteri.aktif ? 'Müşteri pasife alınsın mı? Aramalarda yine görünür ama pasif işaretlenir.' : 'Müşteri tekrar aktif yapılsın mı?') && musteriGuncelle({ aktif: !musteri.aktif })}>{musteri && !musteri.aktif ? 'Aktif Yap' : 'Pasife Al'}</button>
          <button className="k-btn turuncu" onClick={() => setPencere('ileri')}>İleri Tarihli <span className={`k-sayi ${ileriSayisi ? 'var' : ''}`}>{ileriSayisi}</span></button>
          <button className="k-btn acikmavi" disabled={!musteri} onClick={() => setPencere('telefon')}>Ek Telefonlar <span className="k-sayi">{musteri?.telefonlar.length ?? 0}</span></button>
          <button className="k-btn beyaz k-telata" disabled={!musteri} onClick={() => setPencere('telefon')}>Ek Telefon Ata</button>
          <button className="k-btn k-wa" disabled={!musteri} onClick={() => setPencere('whatsapp')} title="Müşteriyle WhatsApp'ta konuş">
            <img src={`${import.meta.env.BASE_URL}whatsapp.png`} alt="" width="24" height="24" style={{ verticalAlign: 'middle', marginRight: 6 }} />WhatsApp</button>
          <button className="k-btn turuncu" disabled={!musteri} onClick={() => setPencere('yeniAdres')}>+ Yeni Adres</button>
          <button className="k-btn mavi" disabled={!adres} onClick={() => setPencere('adresDuzenle')}>Adres Düzenle</button>
        </div>
        <div className="k-cubuk">
          <button className="k-btn mavi" disabled={!musteri} onClick={() => setEkstreAcik((x) => !x)}>Müşteri Ekstresi <kbd>F10</kbd></button>
          <button className="k-btn turuncu" onClick={yeni}>+ Yeni Sipariş</button>
          <button className="k-btn kirmizi" disabled={!iptal} onClick={iptal} title="Ekrandaki siparişi iptal et, kutusunu kaldır">Sipariş İptal</button>
          <span className="k-sms">
            <button className="k-btn sifre-al" disabled={mgKapali} onClick={sifreAl} title={!musteri ? undefined : !smsNo ? 'Müşterinin cep numarası yok' : `Milangaz kampanya şifresi ${telefonGoster('0' + smsNo)} numarasına SMS ile gider`}>{mgSuruyor && mg?.is === 'sifre' ? 'Bekleyin…' : 'Şifre Al'}</button>
            <input className="k-kutu" placeholder="DNA SMS şifresi" aria-label="DNA SMS şifresi" value={s.dna} onChange={(e) => s.setDna(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && dna) { e.preventDefault(); sifreOnayla() } }} />
            <button className="k-btn sifre-onay" disabled={mgKapali || !dna} onClick={sifreOnayla} title={musteri && !dna ? 'Önce müşterinin söylediği şifreyi yazın' : 'Yazılan şifreyi DNA Tech\'te onaylar'}>{mgSuruyor && mg?.is === 'onay' ? 'Bekleyin…' : mgOnayli ? '✓ Onaylandı' : 'Onayla'}</button>
          </span>
          <button className="k-btn k-ariza" disabled={!musteri} onClick={() => { setArizaMesaj(''); if (s.adresSor) setAdresAcik(true); else setArizaAcik(true) }}>⚠ Arıza Kaydı</button>
          <button className="k-btn yesil" disabled={!musteri || s.satirlar.length === 0 || s.kayit.durum === 'kaydediliyor'} onClick={kaydet}>
            ✓ {s.kayit.durum === 'kaydediliyor' ? 'Kaydediliyor…' : s.ileri ? 'İleri Tarihe Kaydet' : 'Sipariş Kaydet'} <kbd>F9</kbd>
          </button>
        </div>
      </div>

      {islemHata && <div className="k-mesaj hata">{islemHata}</div>}
      {tahMesaj && <div className="k-mesaj tamam" role="status" onClick={() => setTahMesaj('')}>✓ {tahMesaj}</div>}
      {arizaMesaj && <div className="k-mesaj" style={{ background: 'var(--ariza-acik)', color: ARIZA_RENK }} onClick={() => setArizaMesaj('')}>{arizaMesaj}</div>}
      {musteri && arizaAcik && <ArizaPencere musteriId={musteri.id} musteriAd={adSoyad(musteri)} adresId={s.adresId} plasiyerId={s.plasiyerId} plasiyerler={s.plasiyerler} semttekiler={s.secilecekler}
        kapat={() => setArizaAcik(false)} bitti={(m) => { setArizaAcik(false); setArizaMesaj(m) }} />}
      {musteri && ekstreAcik && <Ekstre musteri={musteri} kapat={() => setEkstreAcik(false)} />}
      {pencere === 'ileri' && <IleriPencere s={s} kapat={() => setPencere('')} adresSor={() => setAdresAcik(true)} />}
      {musteri && pencere === 'whatsapp' && <WhatsappPencere musteri={musteri} arayan={s.arayan} aranan={aranan} toplam={s.toplam} yonetici={yonetici} kapat={() => setPencere('')} degisti={s.yenile} />}
      {musteri && pencere === 'tahsilat' && <TahsilatEkle musteri={{ id: musteri.id, ad: adSoyad(musteri) }} kapat={() => setPencere('')} bitti={(m) => { setPencere(''); setTahMesaj(m); s.yenile() }} />}
      {pencere === 'musteri' && <MusteriPencere ilk={musteri?.id} yonetici={yonetici} kapat={() => { setPencere(''); s.yenile() }} />}
      {musteri && pencere === 'telefon' && <TelefonPencere musteri={musteri} kapat={() => setPencere('')} degisti={s.yenile} />}
      {musteri && (pencere === 'yeniAdres' || pencere === 'adresDuzenle') && <AdresPencere musteri={musteri} adres={pencere === 'adresDuzenle' ? musteri.adresler.find((a) => a.id === duzenlenen) ?? adres : null} kapat={() => { setPencere(''); setDuzenlenen(null) }}
        kaydedildi={(id) => { const listede = duzenlenen != null; setPencere(''); setDuzenlenen(null); if (!listede) { s.setAdresId(id); setAdresAcik(false) } s.yenile() }} />}
      {musteri && adresAcik && !pencere && <AdresSecPencere key={musteri.id} s={s} aktif={aktif} numara={telefonlar[0]?.numara ?? null} sec={(id) => { s.setAdresId(id); setAdresAcik(false); s.aramaRef.current?.focus() }}
        duzenle={(id) => { setDuzenlenen(id); setPencere('adresDuzenle') }} yeni={() => setPencere('yeniAdres')} kapat={() => setAdresAcik(false)} />}
      {aktif && konumAcik && <KonumPencere adres={adres} musteriVar={!!musteri} adresSor={s.adresSor} yazimDegisti={s.adresDegisti} degisti={s.yenile} sec={() => setAdresAcik(true)} kapat={() => konumAcikYap(false)} />}
      {yeniAcik && <YeniMusteri ilk={s.arama} kapat={() => setYeniAcik(false)} acildi={(id) => { setYeniAcik(false); s.musteriAc(id) }} />}
    </div>
  )
}
