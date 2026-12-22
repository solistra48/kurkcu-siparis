import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, tarih, tl } from '../lib/format'
import { AKTARICI_AYAR, AktariciYok, arnivaVeri, type ACari, type AVeri } from '../lib/arniva'
import { CariSec } from './ArnivaPencere'
import { tahYontem, type Tah } from '../pages/Arniva'
import './arniva.css'

type Esleme = { id: string; kodu: string | null; adi: string }

// Tahsilatları Arniva'ya gönderme penceresi. Arniva API'sinde tahsilat bölümü henüz yok: cari eşleştirme şimdiden yapılır,
// gönderim Arniva tarafı hazır olunca açılacak. O zamana kadar tahsilatlar Arniva'ya elle girilip "Elle işlendi" denir.
export const TAHSILAT_API_HAZIR = false

export default function ArnivaTahsilatPencere({ liste, kapat }: { liste: Tah[]; kapat: (degisti: boolean) => void }) {
  const [veri, setVeri] = useState<AVeri | null>(null)
  const [cari, setCari] = useState<Record<number, Esleme>>({})
  const [hata, setHata] = useState(''), [yok, setYok] = useState(false), [degisti, setDegisti] = useState(false)

  const yukle = useCallback(async () => {
    setHata(''); setYok(false)
    try {
      const v = await arnivaVeri()
      const m = [...new Set(liste.map((x) => x.musteri_id).filter((x): x is number => x != null))], c: Record<number, Esleme> = {}
      for (let i = 0; i < m.length; i += 150) {
        const { data, error } = await sb.from('arniva_cari').select('musteri_id, cari_id, kodu, adi').eq('firma', v.firma).in('musteri_id', m.slice(i, i + 150))
        if (error) throw error
        for (const x of data ?? []) c[x.musteri_id] = { id: x.cari_id, kodu: x.kodu, adi: x.adi }
      }
      setCari(c); setVeri(v)
    } catch (e) { hataKaydet(e); setYok(e instanceof AktariciYok); setHata(hataMetni(e)) }
  }, [liste])
  useEffect(() => { yukle() }, [yukle])

  const cariYaz = async (musteri: number, c: ACari) => {
    const { error } = await sb.from('arniva_cari').upsert({ firma: veri!.firma, musteri_id: musteri, cari_id: c.id, kodu: c.kodu, adi: c.adi })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setHata(''); setDegisti(true); setCari((e) => ({ ...e, [musteri]: { id: c.id, kodu: c.kodu, adi: c.adi } }))
  }
  const engel = (x: Tah) => !x.musteri_id ? 'Müşterisi yok' : !cari[x.musteri_id] ? 'Cari seçilmedi' : ''
  const hazir = liste.filter((x) => !engel(x))
  const musteriler = [...new Map(liste.filter((x) => x.musteri_id != null).map((x) => [x.musteri_id!, x])).values()]

  return (
    <div className="pencere-arka">
      <div className="pencere arniva" role="dialog" aria-label="Tahsilatları Arniva'ya gönder">
        <header><h2>Arniva'ya tahsilat gönder</h2>{veri && <span className="firma">Firma {veri.firma.replace('/', ' · Dönem ')}</span>}</header>
        <div className="ic">
          {!TAHSILAT_API_HAZIR && <div className="k-mesaj uyari" style={{ margin: '0 0 12px' }}>Arniva'da tahsilat bölümü henüz açılmadı. Cari eşleştirmesini şimdiden yapabilirsiniz, Arniva hazır olunca tahsilatlar buradan tek tuşla gidecek. O zamana kadar tahsilatları Arniva'ya elle girip listede <b>Elle işlendi</b> deyin.</div>}
          {hata && <div className="k-mesaj hata" style={{ margin: '0 0 12px' }}>{hata} {yok && <>Aktarıcı kuruluysa <a href={AKTARICI_AYAR} target="_blank" rel="noreferrer">ayar sayfasını</a> açıp kontrol edin. </>}<button className="baglanti" onClick={yukle}>Yeniden dene</button></div>}
          {!veri ? !hata && <p>Arniva'dan cari listesi alınıyor…</p> : <>
            {musteriler.some((x) => !cari[x.musteri_id!]) && <>
              <h3>Arniva carisi seçilmemiş müşteriler (bir kez yapılır)</h3>
              <table className="k-tablo"><thead><tr><th>Müşteri</th><th>Arniva carisi</th></tr></thead><tbody>
                {musteriler.filter((x) => !cari[x.musteri_id!]).map((x) => <tr key={x.musteri_id}><td><b>{adSoyad(x.musteri ?? {})}</b><br /><small>{x.musteri?.mava_kodu}</small></td>
                  <td><CariSec x={x} veri={veri} kilit={false} sec={(y) => cariYaz(x.musteri_id!, y)} acildi={(y) => { setVeri((v) => v && { ...v, cariler: [...v.cariler, y] }); return cariYaz(x.musteri_id!, y) }} /></td></tr>)}
              </tbody></table>
            </>}
            <h3>Tahsilatlar</h3>
            <table className="k-tablo"><thead><tr><th>Tarih</th><th>Müşteri</th><th>Arniva carisi</th><th>Ödeme şekli</th><th>Banka / vade</th><th className="sag">Tutar</th><th>Durum</th></tr></thead><tbody>
              {liste.map((x) => {
                const c = x.musteri_id != null ? cari[x.musteri_id] : undefined, n = engel(x)
                return <tr key={x.id} className={n ? 'engel' : ''}>
                  <td>{tarih(x.zaman)}</td><td>{adSoyad(x.musteri ?? {})}</td>
                  <td>{c ? <>{c.adi}<br /><small>{c.kodu}</small></> : ''}</td>
                  <td>{tahYontem(x)}</td><td>{x.pos?.ad ?? (x.vade ? tarih(x.vade) : '')}</td>
                  <td className="sag">{x.yontem === 'iade' ? '−' : ''}{tl(x.tutar)}</td>
                  <td>{n || 'Hazır'}</td>
                </tr>
              })}
            </tbody></table>
          </>}
        </div>
        <footer>
          <span className="bosluk">{veri && `${hazir.length} / ${liste.length} tahsilat hazır`}</span>
          <button className="k-btn beyaz" onClick={() => kapat(degisti)}>Kapat</button>
          <button className="k-btn yesil" disabled={!TAHSILAT_API_HAZIR || !veri || !hazir.length} title={TAHSILAT_API_HAZIR ? '' : 'Arniva tahsilat bölümü hazır olunca açılacak'}>Arniva'ya gönder</button>
        </footer>
      </div>
    </div>
  )
}
