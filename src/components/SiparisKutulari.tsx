import { useEffect } from 'react'
import { useSiparis } from '../lib/useSiparis'
import { adSoyad, telefonGoster } from '../lib/format'
import type { Kutular } from '../lib/kutular'
import SiparisAl from '../pages/SiparisAl'
import SiparisAlKlasik from '../pages/SiparisAlKlasik'

// Açık siparişlerin hepsi hazırda tutulur, yalnız seçili olan görünür; böylece kutudan kutuya geçince yazılanlar kaybolmaz
export default function SiparisKutulari({ kutular, ekranda, klasik, sayfayaGit }: { kutular: Kutular; ekranda: boolean; klasik: boolean; sayfayaGit: () => void }) {
  const bekleyen = kutular.liste.map((k, i) => ({ ...k, sira: i + 1 })).filter((k) => !k.goruldu)
  return <>
    {kutular.liste.map((k) => <Sayfa key={k.id} id={k.id} no={k.no} aktif={ekranda && k.id === kutular.aktif} klasik={klasik} kutular={kutular} />)}
    {!ekranda && bekleyen.length > 0 && <div className="kutu-uyari" role="alert">
      <b>📞 Bekleyen arama:</b>
      {bekleyen.map((k) => <button key={k.id} className="kutu yeni" onClick={() => { kutular.sec(k.id); sayfayaGit() }}>Sipariş {k.sira} · {k.ad}</button>)}
    </div>}
  </>
}

function Sayfa({ id, no, aktif, klasik, kutular }: { id: number; no?: string; aktif: boolean; klasik: boolean; kutular: Kutular }) {
  const { gonderildi, bildir } = kutular
  const s = useSiparis({ no, gonderildi: (m) => gonderildi(id, m) })
  const bos = !s.musteri && !s.arama && !s.notlar
  const ad = s.musteri ? adSoyad(s.musteri) : s.gelenArama ? `${telefonGoster(s.gelenArama)}${s.sonuclar.length > 1 ? ` · ${s.sonuclar.length} müşteri` : s.bulunamadi ? ' · kayıtsız' : ''}` : s.arama
  const sepetli = s.satirlar.length > 0
  // İçi temizlenen kutu artık o aramanın kutusu değildir
  useEffect(() => { bildir(id, { ad, bos, sepetli, ...(bos ? { no: undefined } : {}) }) }, [id, ad, bos, sepetli, bildir])
  const { aramaRef } = s
  useEffect(() => { if (aktif && bos) aramaRef.current?.focus() }, [aktif]) // eslint-disable-line react-hooks/exhaustive-deps
  const serit = aktif ? <Serit kutular={kutular} /> : null
  return <div style={{ display: aktif ? 'contents' : 'none' }}>{klasik ? <SiparisAlKlasik s={s} aktif={aktif} serit={serit} /> : <SiparisAl s={s} aktif={aktif} serit={serit} />}</div>
}

function Serit({ kutular }: { kutular: Kutular }) {
  const { liste, aktif, mesaj, sec, ekle, kapat } = kutular
  return (
    <div className="kutu-serit">
      {liste.map((k, i) => (
        <span key={k.id} className={`kutu ${k.id === aktif ? 'acik' : k.goruldu ? '' : 'yeni'}`}>
          <button onClick={() => sec(k.id)} aria-current={k.id === aktif} title={k.goruldu ? undefined : 'Henüz bakılmadı'}><b>Sipariş {i + 1}</b>{k.ad && <span> · {k.ad}</span>}</button>
          {(liste.length > 1 || !k.bos) && <button className="kutu-kapat" aria-label={`Sipariş ${i + 1} kutusunu kapat`} title="Kutuyu kapat" onClick={() => (!k.sepetli || confirm(`Sipariş ${i + 1} (${k.ad}) gönderilmedi. Yine de kapatılsın mı?`)) && kapat(k.id)}>✕</button>}
        </span>
      ))}
      <button className="kutu-ekle" onClick={ekle} title="Boş sipariş aç" aria-label="Boş sipariş aç">+</button>
      {mesaj && <span className="kutu-mesaj" role="status">✓ {mesaj}</span>}
    </div>
  )
}
