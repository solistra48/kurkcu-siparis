import { AdetKutusu, FiyatKutusu } from '../components/SepetKutulari'
import YerSecimi from '../components/YerSecimi'
import { useEffect, useState, type ReactNode } from 'react'
import { sb } from '../lib/supabase'
import { tl, adSoyad } from '../lib/format'
import { type SiparisDurumu, type Yontem } from '../lib/useSiparis'
import { YeniMusteri } from './SiparisAl'
import { EkstrePencere, AdresPencere, TelefonPencere } from '../components/MusteriIslemleri'
import { BekleyenSiparisler } from '../components/BekleyenSiparis'
import { ArizaPencere, ARIZA_RENK } from '../components/ArizaPencere'
import './klasik.css'

// MAVA'daki Sipariş Al düzeni: solda form, sağda ürün sekmeleri ve sepet, altta düğme çubukları
export default function SiparisAlKlasik({ s, aktif, serit, iptal, yeni }: { s: SiparisDurumu; aktif: boolean; serit: ReactNode; iptal?: () => void; yeni: () => void }) {
  const { musteri, adres } = s
  const [aramaTuru, setAramaTuru] = useState('tel')
  const [gruplar, setGruplar] = useState<{ id: number; ad: string }[]>([])
  const [ileriAcik, setIleriAcik] = useState(!!s.ileri)
  const [yeniAcik, setYeniAcik] = useState(false)
  const [kullanici, setKullanici] = useState('')
  const [ileriSayisi, setIleriSayisi] = useState(0)
  const [pencere, setPencere] = useState<'' | 'ekstre' | 'yeniAdres' | 'adresDuzenle' | 'telefon'>('')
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
    sb.auth.getUser().then(({ data }) => setKullanici((data.user?.email ?? '').split('@')[0].toLocaleUpperCase('tr-TR')))
    sb.from('siparis').select('id', { count: 'exact', head: true }).gt('ileri_tarih', new Date().toISOString()).neq('durum', 'iptal')
      .then(({ count }) => setIleriSayisi(count ?? 0))
  }, [s.kayit.durum])

  useEffect(() => {
    if (!aktif) return
    const tus = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) s.kaydet()
      if (e.key === 'Escape' && !pencere && !yeniAcik && !arizaAcik) iptal?.()
    }
    addEventListener('keydown', tus)
    return () => removeEventListener('keydown', tus)
  })

  const plasiyer = s.plasiyerler.find((p) => p.id === s.plasiyerId)
  const ro = (v: string | null | undefined) => <input className="k-kutu salt" readOnly value={v ?? ''} />
  const yontemSec = (y: Yontem) => { s.setYontem(y); if (y && s.odeme === 'cari') s.setOdeme('tahsil_edilecek') }
  const durumSec = (d: string) => s.setOdeme(d as typeof s.odeme)

  return (
    <div className="klasik k-tam">
      <div className="k-baslik">Sipariş Al</div>
      {serit}

      <div className="k-govde">
        {/* SOL: form */}
        <section className="k-form">
          <div className="k-satir">
            <label>TEL</label>
            <div className="k-ic" style={{ position: 'relative' }}>
              <input ref={s.aramaRef} autoFocus className="k-kutu" value={s.arama} onChange={(e) => { s.setGelenArama(null); s.setArama(e.target.value) }} aria-label="Ara" placeholder={aramaTuru === 'tel' ? 'Telefon numarası' : 'Aranacak metin'} />
              <select className="k-kutu" style={{ maxWidth: 200 }} value={aramaTuru} onChange={(e) => setAramaTuru(e.target.value)} aria-label="Arama türü">
                <option value="tel">Telefon ile</option><option value="isim">Müşteri İsmi ile</option><option value="soyisim">Müşteri Soyismi ile</option>
                <option value="vergi">Vergi No ile</option><option value="apt">Apartman İsmi ile</option>
              </select>
              <button className="k-btn beyaz" onClick={() => { s.setGelenArama(null); s.setArama(s.arama.trim()) }}>BUL</button>
              {s.sonuclar.length > 0 && !musteri && (
                <div className="k-sonuclar">
                  {s.sonuclar.map((r) => (
                    <button key={r.id} onClick={() => s.musteriAc(r.id)}>
                      <b>{adSoyad(r)}</b> <span>{r.telefon}</span> <span>{r.semt}</span> <span>{r.adres}</span>
                    </button>
                  ))}
                </div>
              )}
              {!musteri && s.arama.trim().length >= 2 && !s.araniyor && s.sonuclar.length === 0 && (
                <div className="k-sonuclar"><button onClick={() => setYeniAcik(true)}>Kayıt bulunamadı · <b>+ Yeni müşteri ekle</b></button></div>
              )}
            </div>
          </div>
          <div className="k-satir"><label>SİPARİŞ ALAN</label><div className="k-ic">{ro(kullanici)}<label className="ara">DURUM</label>{ro('YENİ SİPARİŞ')}</div></div>
          <div className="k-satir"><label>MÜŞ.NO</label><div className="k-ic">{ro(musteri?.mava_kodu)}<label className="ara">GRUBU</label><select className="k-kutu" aria-label="Müşteri grubu" disabled={!musteri} value={musteri?.grup_id ?? ''} title="Grubu değişen müşteri bu grupla kaydedilir, fiyatları gruba göre yenilenir"
              onChange={(e) => { const g = gruplar.find((x) => x.id === Number(e.target.value)); if (g && confirm(`${adSoyad(musteri!)} müşterisinin grubu ${g.ad} olarak kaydedilsin mi?`)) void musteriGuncelle({ grup_id: g.id }) }}>
              {!musteri?.grup_id && <option value=""></option>}{gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
            </select></div></div>
          <div className="k-satir"><label>BAKİYE</label><div className="k-ic"><input className={`k-kutu salt ${s.bakiye && s.bakiye > 0 ? 'kirmizi' : ''}`} readOnly value={musteri && s.bakiye != null ? tl(s.bakiye) : ''} />{musteri && !musteri.aktif && <span className="etiket kirmizi">PASİF</span>}</div></div>
          <div className="k-satir"><label>ADI</label><div className="k-ic">{ro(musteri?.ad)}<label className="ara">SOYADI</label>{ro(musteri?.soyad)}</div></div>
          <div className="k-satir"><label>ADRES</label><div className="k-ic">
            {musteri && musteri.adresler.length > 1
              ? <select className="k-kutu" value={s.adresId ?? ''} onChange={(e) => s.setAdresId(Number(e.target.value))}>{musteri.adresler.map((a) => <option key={a.id} value={a.id}>{a.tip ? `${a.tip} · ` : ''}{a.metin}</option>)}</select>
              : ro(adres?.metin)}
          </div></div>
          <div className="k-satir"><label>TARİF</label><div className="k-ic">{ro(adres?.tarif)}</div></div>
          <div className="k-satir"><label>SEMT</label><div className="k-ic"><YerSecimi semtler={s.semtler} yer={s.yer} sec={s.setYer} kapali={!musteri} sinif="k-kutu" etiket="ara" /></div></div>
          <div className="k-satir"><label>DIŞ KAPI</label><div className="k-ic">
            <input className="k-kutu salt" style={{ maxWidth: 70 }} readOnly value={adres?.dis_kapi ?? ''} placeholder="No:" />
            <label className="ara">İÇ KAPI</label><input className="k-kutu salt" style={{ maxWidth: 70 }} readOnly value={adres?.ic_kapi ?? ''} placeholder="No:" />
            <label className="ara">APARTMAN</label>{ro(adres?.apartman)}
          </div></div>
          <div className="k-satir"><label>BELGE TİPİ</label><div className="k-ic">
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
            <select className="k-kutu" value={s.plasiyerId ?? ''} onChange={(e) => s.setPlasiyerId(Number(e.target.value) || null)}>
              <option value=""></option>{s.plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad.toLocaleUpperCase('tr-TR')}</option>)}
            </select>
            <label className="ara">DEPO</label>{ro(plasiyer?.depo?.[0]?.ad)}
          </div></div>
          <div className="k-satir"><label>ÖDEME ŞEKLİ</label><div className="k-ic">
            <select className="k-kutu" value={s.yontem} onChange={(e) => yontemSec(e.target.value as Yontem)}>
              <option value=""></option><option value="nakit">Nakit</option><option value="kart">Kredi Kartı</option><option value="havale">Banka</option>
            </select>
            <label className="ara">DURUMU</label>
            <select className="k-kutu" value={s.odeme} onChange={(e) => durumSec(e.target.value)}>
              <option value="tahsil_edilecek">Tahsil Edilecek</option><option value="tahsil_edildi">Tahsil Edildi</option>
              <option value="cari" disabled={!musteri?.cari_verilir}>Cari{musteri && !musteri.cari_verilir ? ' (verilmez)' : ''}</option>
            </select>
          </div></div>
          <div className="k-satir"><label>NAKİT</label><div className="k-ic">{ro(s.yontem === 'nakit' ? tl(s.toplam) : '')}</div></div>
          <div className="k-satir"><label>KREDİ KARTI</label><div className="k-ic">
            {ro(s.yontem === 'kart' ? tl(s.toplam) : '')}
            {s.yontem === 'kart' && <select className="k-kutu" style={{ maxWidth: 180 }} value={s.posId ?? ''} onChange={(e) => s.setPosId(Number(e.target.value) || null)} aria-label="POS">
              <option value="">Banka seçin</option>{s.poslar.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
            </select>}
          </div></div>
          <div className="k-satir"><label>NOT</label><div className="k-ic"><input className="k-kutu" value={s.notlar} onChange={(e) => s.setNotlar(e.target.value)} /></div></div>
          {ileriAcik && <div className="k-satir"><label>İLERİ TARİH</label><div className="k-ic"><input className="k-kutu" type="datetime-local" value={s.ileri} onChange={(e) => s.setIleri(e.target.value)} /><button className="k-btn beyaz" onClick={() => { s.setIleri(''); setIleriAcik(false) }}>Kaldır</button></div></div>}
        </section>

        {/* SAĞ: ürünler ve sepet */}
        <section className="k-sag">
          <div className="k-sekmeler">
            {s.gruplar.map((g) => <button key={g} className={s.sekme === g ? 'acik' : ''} onClick={() => s.setSekme(g)}>{g.toLocaleUpperCase('tr-TR')}</button>)}
            {!musteri && <span className="k-bos">Müşteri seçince ürünler ve fiyatları gelir</span>}
          </div>
          <div className="k-tablo-kutu">
            <table className="k-tablo">
              <thead><tr><th>ADI</th><th>FİYATI</th></tr></thead>
              <tbody>
                {s.fiyatlar.filter((f) => (f.grup ?? 'Diğer') === s.sekme).map((f) => (
                  <tr key={f.urun_id} className="tikla" onClick={() => s.ekle(f.urun_id)} title="Sepete eklemek için tıklayın">
                    <td>{f.ad}</td>
                    <td>{Number(f.fiyat).toLocaleString('tr-TR')}{f.kaynak !== 'normal' && <span className={`k-rozet ${f.kaynak}`}>{f.kaynak === 'ozel' ? 'özel' : 'grup'}</span>}</td>
                  </tr>
                ))}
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
                    <td><b>{(Number(f.fiyat) * adet).toLocaleString('tr-TR')}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Müşteri tekrar aradıysa bekleyen siparişi burada; ürün eklenince sepetin altına iner */}
            {s.bekleyen.length > 0 && <BekleyenSiparisler key={musteri?.id} idler={s.bekleyen.map((b) => b.id)} arayan={s.arayan} />}
          </div>
          <div className="k-toplam"><span>Toplam:</span><b>{s.toplam.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</b></div>
        </section>
      </div>

      {s.kayit.durum === 'hata' && <div className="k-mesaj hata">{s.kayit.mesaj}</div>}

      <div className="k-alt">
        <div className="k-cubuk">
          <button className="k-btn kirmizi" disabled={!musteri} onClick={() => musteri && confirm(musteri.aktif ? 'Müşteri pasife alınsın mı? Aramalarda yine görünür ama pasif işaretlenir.' : 'Müşteri tekrar aktif yapılsın mı?') && musteriGuncelle({ aktif: !musteri.aktif })}>{musteri && !musteri.aktif ? 'Aktif Yap' : 'Pasife Al'}</button>
          <button className="k-btn turuncu" onClick={() => setIleriAcik((x) => !x)}>İleri Tarihli <span className="k-sayi">{ileriSayisi}</span></button>
          <button className="k-btn acikmavi" disabled={!musteri} onClick={() => setPencere('telefon')}>Ek Telefonlar <span className="k-sayi">{musteri?.telefonlar.length ?? 0}</span></button>
          <button className="k-btn beyaz" disabled={!musteri} onClick={() => setPencere('telefon')}>Ek Telefon Ata</button>
          <button className="k-btn turuncu" disabled={!musteri} onClick={() => setPencere('yeniAdres')}>+ Yeni Adres</button>
          <button className="k-btn mavi" disabled={!adres} onClick={() => setPencere('adresDuzenle')}>Adres Düzenle</button>
        </div>
        <div className="k-cubuk">
          <button className="k-btn mavi" disabled={!musteri} onClick={() => setPencere('ekstre')}>Müşteri Ekstresi</button>
          <button className="k-btn turuncu" onClick={yeni}>+ Yeni Sipariş</button>
          <button className="k-btn kirmizi" disabled={!iptal} onClick={iptal} title="Ekrandaki siparişi iptal et, kutusunu kaldır">Sipariş İptal</button>
          <button className="k-btn yesilacik" disabled title="Milangaz bağlantısı sonra eklenecek">Şifre Al</button>
          <input className="k-kutu" style={{ maxWidth: 125 }} placeholder="DNA SMS şifresi" value={s.dna} onChange={(e) => s.setDna(e.target.value)} />
          <button className="k-btn" style={{ background: ARIZA_RENK, color: '#fff' }} disabled={!musteri} onClick={() => { setArizaMesaj(''); setArizaAcik(true) }}>⚠ Arıza Kaydı</button>
          <button className="k-btn yesil" disabled={!musteri || s.satirlar.length === 0 || s.kayit.durum === 'kaydediliyor'} onClick={s.kaydet}>
            ✓ {s.kayit.durum === 'kaydediliyor' ? 'Kaydediliyor…' : 'Sipariş Kaydet'}
          </button>
        </div>
      </div>

      {islemHata && <div className="k-mesaj hata">{islemHata}</div>}
      {arizaMesaj && <div className="k-mesaj" style={{ background: '#F3E8FF', color: ARIZA_RENK }} onClick={() => setArizaMesaj('')}>{arizaMesaj}</div>}
      {musteri && arizaAcik && <ArizaPencere musteriId={musteri.id} musteriAd={adSoyad(musteri)} adresId={s.adresId} plasiyerId={s.plasiyerId} plasiyerler={s.plasiyerler}
        kapat={() => setArizaAcik(false)} bitti={(m) => { setArizaAcik(false); setArizaMesaj(m) }} />}
      {musteri && pencere === 'ekstre' && <EkstrePencere musteri={musteri} kapat={() => setPencere('')} />}
      {musteri && pencere === 'telefon' && <TelefonPencere musteri={musteri} kapat={() => setPencere('')} degisti={s.yenile} />}
      {musteri && (pencere === 'yeniAdres' || pencere === 'adresDuzenle') && <AdresPencere musteri={musteri} adres={pencere === 'adresDuzenle' ? adres : null} kapat={() => setPencere('')}
        kaydedildi={(id) => { setPencere(''); s.setAdresId(id); s.yenile() }} />}
      {yeniAcik && <YeniMusteri ilk={s.arama} kapat={() => setYeniAcik(false)} acildi={(id) => { setYeniAcik(false); s.musteriAc(id) }} />}
    </div>
  )
}
