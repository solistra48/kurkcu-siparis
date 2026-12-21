import { useEffect, useRef, useState } from 'react'
import { useSiparis } from '../lib/useSiparis'
import { adSoyad, telefonGoster, telefonMu } from '../lib/format'
import { ayniNo, type Kutu, type Kutular } from '../lib/kutular'
import SiparisAl from '../pages/SiparisAl'
import SiparisAlKlasik from '../pages/SiparisAlKlasik'

// Açık siparişlerin hepsi hazırda tutulur, yalnız seçili olan görünür; böylece kutudan kutuya geçince yazılanlar kaybolmaz
export default function SiparisKutulari({ kutular, ekranda, klasik, sayfayaGit }: { kutular: Kutular; ekranda: boolean; klasik: boolean; sayfayaGit: () => void }) {
  const bekleyen = kutular.liste.filter((k) => !k.goruldu)
  return <>
    {kutular.liste.map((k) => <Sayfa key={k.id} kutu={k} aktif={ekranda && k.id === kutular.aktif} klasik={klasik} kutular={kutular} />)}
    {!ekranda && bekleyen.length > 0 && <div className="kutu-uyari" role="alert">
      <b>📞 Bekleyen arama:</b>
      {bekleyen.map((k) => <button key={k.id} className="kutu yeni" onClick={() => { kutular.sec(k.id); sayfayaGit() }}>{k.ad}</button>)}
    </div>}
  </>
}

function Sayfa({ kutu, aktif, klasik, kutular }: { kutu: Kutu; aktif: boolean; klasik: boolean; kutular: Kutular }) {
  const { gonderildi, bildir, taslakYaz, kapat } = kutular
  const { id } = kutu
  const [ilk] = useState(kutu) // kutu açılırkenki hâli; sonrasını sayfa kendi yönetir
  const s = useSiparis({ no: ilk.no, taslak: ilk.taslak, gonderildi: (m) => gonderildi(id, m) })
  const bos = !s.musteri && !s.arama && !s.notlar && !s.bekleyenMusteri
  const ad = s.musteri ? adSoyad(s.musteri) : s.bekleyenMusteri ? 'Yükleniyor…' : s.gelenArama ? `${telefonGoster(s.gelenArama)}${s.sonuclar.length > 1 ? ` · ${s.sonuclar.length} müşteri` : s.bulunamadi ? ' · kayıtsız' : ''}` : s.arama || s.notlar
  const mesgul = s.kayit.durum === 'kaydediliyor'
  // İçi temizlenen ya da başka numaranın müşterisi açılan kutu artık o aramanın kutusu değildir; o numara yeniden gelince ayrı kutu açılır
  const noKayitli = !!kutu.no && !!s.musteri?.telefonlar.some((t) => ayniNo(kutu.no, t.numara))
  const acilmisti = useRef(false)
  useEffect(() => { if (noKayitli) acilmisti.current = true }, [noKayitli])
  const baska = !!kutu.no && !!s.musteri && !noKayitli && (acilmisti.current || (telefonMu(s.arama) && s.arama.replace(/\D/g, '').length >= 10 && !ayniNo(kutu.no, s.arama)))
  useEffect(() => { bildir(id, { ad, bos, mesgul, ...(bos || baska ? { no: undefined } : {}) }) }, [id, ad, bos, baska, mesgul, bildir])
  const taslak = JSON.stringify(s.taslak)
  useEffect(() => { taslakYaz(id, JSON.parse(taslak)) }, [id, taslak, taslakYaz])
  const iptal = () => { if (!bos && !mesgul && (!Object.keys(s.sepet).length || confirm(`${ad} siparişi iptal edilsin mi? Girilenler silinir.`))) kapat(id) }
  const { aramaRef } = s
  useEffect(() => { if (aktif && bos) aramaRef.current?.focus() }, [aktif]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // F2
    if (!aktif) return
    const f = () => { aramaRef.current?.focus(); aramaRef.current?.select() }
    addEventListener('siparis-ara', f); return () => removeEventListener('siparis-ara', f)
  }, [aktif, aramaRef])
  const serit = aktif ? <Serit kutular={kutular} /> : null
  return <div style={{ display: aktif ? 'contents' : 'none' }}>{klasik ? <SiparisAlKlasik s={s} aktif={aktif} serit={serit} iptal={bos ? undefined : iptal} yeni={kutular.ekle} /> : <SiparisAl s={s} aktif={aktif} serit={serit} iptal={bos ? undefined : iptal} />}</div>
}

function Serit({ kutular }: { kutular: Kutular }) {
  const { liste, aktif, mesaj, sec, ekle } = kutular
  // Aynı müşterinin birden çok siparişi açıksa hangisi olduğu yazar: 1. sipariş, 2. sipariş
  const sira = (k: Kutu) => { const l = k.ad ? liste.filter((x) => x.ad === k.ad) : []; return l.length > 1 ? l.indexOf(k) + 1 : 0 }
  return (
    <div className="kutu-serit">
      {liste.map((k) => (
        <span key={k.id} className={`kutu ${k.id === aktif ? 'acik' : k.goruldu ? '' : 'yeni'}`}>
          <button onClick={() => sec(k.id)} aria-current={k.id === aktif} title={`${k.ad || 'Boş sipariş'}${k.goruldu ? '' : ' · henüz bakılmadı'}`}><span>{k.ad || 'Boş'}</span>{sira(k) > 0 && <i>{sira(k)}. sipariş</i>}</button>
        </span>
      ))}
      <button className="kutu-ekle" onClick={ekle} title="Boş sipariş aç" aria-label="Boş sipariş aç">+</button>
      {mesaj && <span className="kutu-mesaj" role="status">✓ {mesaj}</span>}
    </div>
  )
}
