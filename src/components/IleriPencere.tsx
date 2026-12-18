import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, saat, tarih, tl } from '../lib/format'
import { Pencere } from './MusteriIslemleri'

type Kayit = {
  id: number; fis_no: number; ileri_tarih: string; ileri_otomatik: boolean; mola_bekliyor: boolean; notlar: string | null
  musteri: { ad: string | null; soyad: string | null; unvan: string | null } | null; plasiyer: { ad: string } | null
  satirlar: { adet: number; birim_fiyat: number; urun: { ad: string } | null }[]
}
const iki = (n: number) => String(n).padStart(2, '0')
const dkSonra = (dk: number) => yerel(new Date(Date.now() + dk * 60_000).toISOString())
const gunEkle = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}` }
const gunAdi = (z: string) => new Date(z).toLocaleDateString('tr-TR', { weekday: 'long' })
const yerel = (z: string) => { const d = new Date(z); return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}T${iki(d.getHours())}:${iki(d.getMinutes())}` }

// Üstte açık siparişin ileri tarihi seçilir, altta bekleyen ileri tarihli siparişler yönetilir
export default function IleriPencere({ musteri, ileri, setIleri, elle, setElle, kapat, degisti }: { musteri: string | null; ileri: string; setIleri: (v: string) => void; elle: boolean; setElle: (v: boolean) => void; kapat: () => void; degisti: () => void }) {
  const [gun, setGun] = useState((ileri || dkSonra(60)).slice(0, 10))
  const [saati, setSaati] = useState((ileri || dkSonra(60)).slice(11, 16))
  const [liste, setListe] = useState<Kayit[] | null>(null)
  const [duzen, setDuzen] = useState<{ id: number; v: string } | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(() => {
    sb.from('siparis').select('id, fis_no, ileri_tarih, ileri_otomatik, mola_bekliyor, notlar, musteri:musteri_id(ad, soyad, unvan), plasiyer:plasiyer_id(ad), satirlar:siparis_satir(adet, birim_fiyat, urun:urun_id(ad))')
      .eq('ileri_bekliyor', true).in('durum', ['yeni', 'yolda']).order('ileri_tarih').then(({ data, error }) => {
        if (error) { hataKaydet(error); setHata(hataMetni(error)); setListe([]) } else setListe((data ?? []) as unknown as Kayit[])
      })
  }, [])
  useEffect(yukle, [yukle])
  const gecmis = (v: string) => !(new Date(v).getTime() > Date.now())
  const uygula = () => {
    const v = `${gun}T${saati}`
    if (!gun || !saati || gecmis(v)) return setHata('Şu andan sonraki bir gün ve saat seçin.')
    setIleri(v); kapat()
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
    const z = new Date(duzen.v)
    void guncelle(k, { ileri_tarih: z.toISOString() })
  }
  return (
    <Pencere genis baslik="İleri Tarihli Siparişler" kapat={kapat}>
      {musteri ? (
        <div className="k-ileri-yeni">
          <b>{musteri} siparişini ne zaman gönderelim?</b>
          <div className="k-ileri-sec">
            {([['+30 dk', 30], ['+45 dk', 45], ['+1 saat', 60]] as const).map(([ad, dk]) => <button key={ad} className={`dugme ${`${gun}T${saati}` === dkSonra(dk) ? 'koyu' : ''}`} onClick={() => { const z = dkSonra(dk); setGun(z.slice(0, 10)); setSaati(z.slice(11)) }}>{ad}</button>)}
            {([['Yarın', 1], ['2 gün sonra', 2], ['1 hafta sonra', 7]] as const).map(([ad, n]) => <button key={ad} className={`dugme ${gun === gunEkle(n) ? 'koyu' : ''}`} onClick={() => { setGun(gunEkle(n)); setSaati('09:00') }}>{ad}</button>)}
            <input type="date" className="giris-kutu" min={gunEkle(0)} value={gun} onChange={(e) => setGun(e.target.value)} aria-label="Gün" />
            <input type="time" className="giris-kutu" value={saati} onChange={(e) => setSaati(e.target.value)} aria-label="Saat" />
          </div>
          <div className="k-ileri-sec" role="radiogroup" aria-label="Saati gelince">
            <b>Saati gelince:</b>
            <label><input type="radio" name="ileri-nasil" checked={!elle} onChange={() => setElle(false)} /> Plasiyere otomatik gönder</label>
            <label><input type="radio" name="ileri-nasil" checked={elle} onChange={() => setElle(true)} /> Bana pencere aç, ben göndereyim</label>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="dugme ana" onClick={uygula}>Bu tarihe al</button>
            {ileri && <button className="dugme" onClick={() => { setIleri(''); kapat() }}>İleri tarihi kaldır</button>}
          </div>
          <small className="soluk">Tarihi seçtikten sonra ürünleri ekleyip İleri Tarihe Kaydet'e basın.</small>
        </div>
      ) : <p className="soluk" style={{ margin: 0 }}>Yeni bir siparişi ileri tarihe almak için önce müşteriyi açın.</p>}
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <h3 style={{ margin: '4px 0 0', fontSize: 16 }}>Bekleyen ileri tarihli siparişler{liste ? ` (${liste.length})` : ''}</h3>
      <div style={{ maxHeight: '46vh', overflow: 'auto' }}>
        <table className="k-tablo sol">
          <thead><tr><th>Tarih</th><th>Saati gelince</th><th>Müşteri</th><th>Ürünler</th><th>Plasiyer</th><th>Tutar</th><th /></tr></thead>
          <tbody>
            {!liste && <tr><td colSpan={7}>Yükleniyor…</td></tr>}
            {liste && !liste.length && <tr><td colSpan={7} style={{ padding: 14 }}>İleri tarihli sipariş yok.</td></tr>}
            {liste?.map((k) => (
              <tr key={k.id}>
                <td>{duzen?.id === k.id ? <input type="datetime-local" className="k-kutu" aria-label="Yeni tarih" value={duzen.v} onChange={(e) => setDuzen({ id: k.id, v: e.target.value })} /> : <><b>{tarih(k.ileri_tarih)} {saat(k.ileri_tarih)}</b><br /><small>{gunAdi(k.ileri_tarih)}</small></>}</td>
                <td>{k.mola_bekliyor ? <b>🍽 Yemek molası bitince</b> : <select className="k-kutu" style={{ minWidth: 158 }} aria-label="Saati gelince" value={k.ileri_otomatik ? 'oto' : 'elle'} onChange={(e) => guncelle(k, { ileri_otomatik: e.target.value === 'oto' })}><option value="oto">Otomatik gönder</option><option value="elle">Pencere aç</option></select>}</td>
                <td>{adSoyad(k.musteri ?? {})}<br /><small>fiş {k.fis_no}{k.notlar ? ` · ${k.notlar}` : ''}</small></td>
                <td>{k.satirlar.map((s) => `${Number(s.adet)} × ${s.urun?.ad ?? ''}`).join(', ')}</td>
                <td>{k.plasiyer?.ad ?? 'Atanmamış'}</td>
                <td>{tl(k.satirlar.reduce((t, s) => t + Number(s.adet) * Number(s.birim_fiyat), 0))}</td>
                <td><div className="k-ileri-tus">{duzen?.id === k.id
                  ? <><button className="k-btn yesil" onClick={() => tarihKaydet(k)}>Kaydet</button><button className="k-btn beyaz" onClick={() => setDuzen(null)}>Vazgeç</button></>
                  : <><button className="k-btn mavi" onClick={() => { setHata(''); setDuzen({ id: k.id, v: yerel(k.ileri_tarih) }) }}>Tarihi değiştir</button>
                    <button className="k-btn turuncu" onClick={() => confirm(`${adSoyad(k.musteri ?? {})} siparişi hemen plasiyere gönderilsin mi?`) && gonder(k)}>Şimdi gönder</button>
                    <button className="k-btn kirmizi" onClick={() => confirm(`${adSoyad(k.musteri ?? {})} siparişi (fiş ${k.fis_no}) iptal edilsin mi?`) && guncelle(k, { durum: 'iptal' })}>İptal</button></>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Pencere>
  )
}
