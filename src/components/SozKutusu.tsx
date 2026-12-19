import { useCallback, useEffect, useState } from 'react'
import { hataMetni, tarih, tl } from '../lib/format'
import Tel from './Tel'
import { kalan, sozleriGetir, type Soz } from '../lib/soz'
import { TahsilatPencere } from '../pages/Kasa'
import SozPencere from './SozPencere'
import SagPanel from './SagPanel'

// Ana sayfanın sağında: bugün ödeme sözü olanlar ve sözünü tutmayanlar
export default function SozKutusu({ bakiyeyeGit }: { bakiyeyeGit: () => void }) {
  const [l, setL] = useState<Soz[] | null>(null)
  const [hata, setHata] = useState('')
  const [al, setAl] = useState<Soz | null>(null)
  const [duzenle, setDuzenle] = useState<Soz | null>(null)
  const yukle = useCallback(() => { sozleriGetir().then((x) => { setL(x); setHata('') }, (e) => setHata(hataMetni(e))) }, [])
  useEffect(() => { yukle(); const t = setInterval(() => { if (!document.hidden) yukle() }, 60000); return () => clearInterval(t) }, [yukle])
  const bugun = (l ?? []).filter((x) => x.durum === 'bugun' || (x.durum === 'odedi')), geciken = (l ?? []).filter((x) => x.durum === 'gecikti')
  const satir = (x: Soz) => (
    <div key={x.musteri_id} className={`soz-satir ${x.durum}`}>
      <div className="soz-ust"><b>{x.ad}</b><b>{x.durum === 'odedi' ? '✓ Ödedi' : tl(kalan(x))}</b></div>
      <div className="soz-alt"><span>{x.gsm && <><Tel no={x.gsm} />{' '}</>}{[x.durum === 'gecikti' && `${tarih(x.tarih)} günü ödeyecekti`, x.durum !== 'odedi' && Number(x.odenen) > 0 && `${tl(x.odenen)} ödedi`, x.notu].filter(Boolean).join(' · ')}</span></div>
      {x.durum !== 'odedi' && <div className="soz-dugme"><button className="dugme ana" onClick={() => setAl(x)}>Tahsilat al</button><button className="dugme" onClick={() => setDuzenle(x)}>Ertele</button></div>}
    </div>
  )
  const bekleyen = bugun.filter((x) => x.durum === 'bugun')
  const ozet = !l ? '…' : [bekleyen.length ? `Bugün ${bekleyen.length} kişi · ${tl(bekleyen.reduce((t, x) => t + kalan(x), 0))}` : bugun.length ? '✓ Bugünkülerin hepsi ödedi' : 'Bugün söz yok', geciken.length && `${geciken.length} tutmadı`].filter(Boolean).join(' · ')
  return (<>
    <SagPanel ad="Ödeme sözleri" ozet={hata ? 'Yüklenemedi' : ozet} renk={geciken.length ? 'kirmizi' : undefined} anahtar="panel:soz">
      {hata ? <div className="uyari kirmizi">{hata}</div> : !l ? <p className="soluk">Yükleniyor…</p> : <>
        {bugun.length ? <>{bugun.map(satir)}<div className="soz-toplam"><span>Bugün beklenen</span><b>{tl(bugun.filter((x) => x.durum === 'bugun').reduce((t, x) => t + kalan(x), 0))}</b></div></> : <p className="soluk" style={{ margin: 0 }}>Bugün ödeme sözü olan yok.</p>}
        {geciken.length > 0 && <><h3 className="soz-baslik">Sözünü tutmayanlar ({geciken.length})</h3>{geciken.slice(0, 10).map(satir)}</>}
        <button className="dugme" onClick={bakiyeyeGit}>{geciken.length > 10 ? `Hepsini gör (${geciken.length})` : 'Müşteri Bakiyesi'}</button>
      </>}
    </SagPanel>
      {al && <TahsilatPencere musteriBaslangic={{ id: al.musteri_id, ad: al.ad, soyad: null }} kapat={() => setAl(null)} bitti={() => { setAl(null); yukle() }} />}
      {duzenle && <SozPencere musteri={{ id: duzenle.musteri_id, ad: duzenle.ad, bakiye: Number(duzenle.bakiye ?? duzenle.tutar) }} soz={duzenle} kapat={() => setDuzenle(null)} bitti={() => { setDuzenle(null); yukle() }} />}
  </>)
}
