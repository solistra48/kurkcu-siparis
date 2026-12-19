import { useEffect, useState } from 'react'
import { hataMetni, telefonYaz } from '../lib/format'
import { hataKaydet } from '../lib/supabase'
import { YEREL, cepAdresi, cepAdresiGetir, cepAdresiKaydet, cepPenceresi } from '../lib/cep'

export default function CepAyari() {
  const [adres, setAdres] = useState(cepAdresi)
  const [kayitli, setKayitli] = useState(cepAdresi)
  const [no, setNo] = useState('')
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  useEffect(() => { void cepAdresiGetir().then((a) => { setKayitli(a); setAdres((x) => x || a) }) }, [])
  const temiz = adres.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  const kaydet = async () => {
    if (!YEREL.test(temiz)) return setMesaj(['kirmizi', 'Adres 192.168.1.50 gibi olmalı.'])
    try { await cepAdresiKaydet(temiz); setAdres(temiz); setKayitli(temiz); setMesaj(['yesil', 'Kaydedildi. Bütün bilgisayarlarda geçerli.']) } catch (e) { hataKaydet(e); setMesaj(['kirmizi', hataMetni(e)]) }
  }
  const pencere = (yol: string, sonra: string) => setMesaj(cepPenceresi(kayitli, yol) ? ['', sonra] : ['kirmizi', 'Firefox küçük pencereyi engelledi. Adres çubuğunun altındaki uyarıdan bu siteye izin verin.'])
  const tel = telefonYaz(no).replace(/\D/g, '')
  return (
    <div className="kart" style={{ maxWidth: 620 }}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Cep telefonu ayarı</h2>
      <p className="soluk" style={{ margin: 0 }}>Numaraların yanındaki telefon işaretine basınca bu telefon arar. Telefonda "Arayan Numara" uygulaması açık olmalı, bilgisayarla aynı Wi-Fi'de olmalı.</p>
      <label className="alan">Telefonun adresi (uygulamanın ekranında yazar)
        <span style={{ display: 'flex', gap: 8 }}><input className="giris-kutu" style={{ flex: 1 }} placeholder="192.168.1.50" value={adres} onChange={(e) => { setAdres(e.target.value); setMesaj(null) }} onKeyDown={(e) => e.key === 'Enter' && void kaydet()} />
          <button className="dugme ana" disabled={!temiz || temiz === kayitli} onClick={kaydet}>Kaydet</button></span></label>
      {kayitli && <>
        <label className="alan">Denemek için bir numara yazın
          <span style={{ display: 'flex', gap: 8 }}><input className="giris-kutu" style={{ flex: 1 }} inputMode="tel" placeholder="0532 123 45 67" value={no} onChange={(e) => setNo(telefonYaz(e.target.value))} />
            <button className="dugme koyu" disabled={!/^0\d{10}$/.test(tel)} onClick={() => pencere(`/ara?no=${tel}`, 'Telefon aramaya başladıysa ayar tamam. Başlamadıysa açılan küçük pencerede sebebi yazar.')}>Ara</button></span></label>
        <button className="dugme" style={{ alignSelf: 'flex-start' }} onClick={() => pencere('/durum', 'Küçük pencerede "arayan-numara" yazısı çıktıysa telefona ulaşılıyor. Boş ya da hatalıysa adres yanlış ya da uygulama kapalı.')}>Bağlantıyı dene</button>
      </>}
      {mesaj && <div className={`uyari ${mesaj[0]}`}>{mesaj[1]}</div>}
    </div>
  )
}
