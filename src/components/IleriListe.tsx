import { useEffect, useRef, useState, type ReactNode } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, saat, tarih } from '../lib/format'
import { ileriYenile, useIleriListe, type IleriKayit as Kayit } from '../lib/ileriListe'
import { gecmis, para, yerel } from '../lib/ileriSaat'
import './ileri.css'

// İleri tarihli pencerelerinin çerçevesi: Esc, × ve dışarı tıklama kapatır
export function IleriCerceve({ baslik, kapat, mesgul = false, sutun, alt, children }: { baslik: string; kapat: () => void; mesgul?: boolean; sutun?: number; alt: ReactNode; children: ReactNode }) {
  const son = useRef(kapat)
  useEffect(() => { son.current = mesgul ? () => {} : kapat })
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); son.current() } }
    addEventListener('keydown', t, true); return () => removeEventListener('keydown', t, true)
  }, [])
  return (
    <div className="pencere-arka" onPointerDown={(e) => { if (e.target === e.currentTarget) son.current() }}>
      <div className={`it ${sutun ? `it-s${sutun}` : ''}`} role="dialog" aria-label={baslik}>
        <header><h2><span>⏰</span> {baslik}</h2><button onClick={kapat} disabled={mesgul} aria-label="Kapat">×</button></header>
        <div className="it-govde">{children}</div>
        {alt}
      </div>
    </div>
  )
}

// Sipariş çoğaldıkça kartlar yan yana dizilir, pencere kaydırmadan sığar
export const ileriSutun = (n: number) => (n > 4 ? 3 : n > 1 ? 2 : 1)

// Bekleyen siparişler: tarihi değiştirme, hemen gönderme, iptal
export default function IleriListe() {
  const { liste, hata: yukHata, adlar } = useIleriListe()
  const [duzen, setDuzen] = useState<{ id: number; v: string; oto: boolean } | null>(null)
  const [hata, setHata] = useState('')
  const guncelle = async (k: Kayit, alan: Record<string, unknown>) => {
    setHata('')
    const { error } = await sb.from('siparis').update(alan).eq('id', k.id)
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    setDuzen(null); await ileriYenile()
  }
  const gonder = async (k: Kayit) => {
    setHata('')
    const { error } = await sb.rpc('ileri_siparis_gonder', { p_siparis: k.id })
    if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
    await ileriYenile()
  }
  const tarihKaydet = (k: Kayit) => {
    if (!duzen?.v || gecmis(duzen.v)) return setHata('Şu andan sonraki bir gün ve saat seçin.')
    void guncelle(k, { ileri_tarih: new Date(duzen.v).toISOString(), ileri_otomatik: duzen.oto })
  }
  return (
    <div className="it-liste">
            {(hata || yukHata) && <div className="it-hata" role="alert">{hata || yukHata}</div>}
            {!liste && !yukHata && <p className="it-bos">Yükleniyor…</p>}
            {liste && !liste.length && <p className="it-bos">Bekleyen ileri tarihli sipariş yok.</p>}
            {liste?.map((k) => {
              const ad = adSoyad(k.musteri ?? {}), ekleyen = k.alan_kullanici && adlar[k.alan_kullanici], duzenle = duzen?.id === k.id
              const tel = k.arayan_numara || [...(k.musteri?.telefonlar ?? [])].sort((x, y) => Number(y.ana) - Number(x.ana))[0]?.numara
              const nasil = k.mola_bekliyor ? 'yemek molası bitince gönderilir' : k.ileri_otomatik ? 'saati gelince otomatik gönderilir' : 'saati gelince ekranda açılır'
              return (
                <section key={k.id} className="it-kart">
                  <div className="it-kbas"><b>{tarih(k.ileri_tarih)} {saat(k.ileri_tarih)}</b><i>Bekliyor</i></div>
                  <div className="it-soluk">{ekleyen ? `Ekleyen: ${ekleyen} (${nasil})` : nasil[0].toLocaleUpperCase('tr-TR') + nasil.slice(1)}</div>
                  <div className="it-kad"><b>{ad}</b> {tel}</div>
                  {k.adres?.metin && <div className="it-soluk">{k.adres.metin}</div>}
                  <div className="it-kurun">
                    {k.satirlar.map((x, i) => <div key={i}><b>{Number(x.adet)} x</b><span>{x.urun?.ad}</span><span>{para(Number(x.adet) * Number(x.birim_fiyat))}</span></div>)}
                    <div className="top"><span>Toplam</span><span>{para(k.satirlar.reduce((t, x) => t + Number(x.adet) * Number(x.birim_fiyat), 0))}</span></div>
                  </div>
                  <div className="it-soluk">Semt: {k.adres?.semt?.ad ?? '—'} · Plasiyer: {k.plasiyer ? k.plasiyer.ad.toLocaleUpperCase('tr-TR') : <b className="yok">SEÇİLMEDİ</b>} · Durum: {k.odeme_durumu === 'cari' ? 'Cari' : 'Tahsil Edilecek'}</div>
                  {k.notlar && <div className="it-knot">Not: {k.notlar}</div>}
                  {duzenle && <div className="it-duzen">
                    <input type="datetime-local" className="it-tarih" aria-label="Yeni tarih" value={duzen.v} onChange={(e) => setDuzen({ ...duzen, v: e.target.value })} />
                    <label><input type="checkbox" checked={duzen.oto} onChange={(e) => setDuzen({ ...duzen, oto: e.target.checked })} /> ⚡ Otomatik gönder</label>
                  </div>}
                  <div className="it-ktus">{duzenle
                    ? <><button className="mavi" onClick={() => tarihKaydet(k)}>Kaydet</button><button onClick={() => { setHata(''); setDuzen(null) }}>Vazgeç</button></>
                    : <><button className="mavi" onClick={() => confirm(`${ad} siparişi hemen plasiyere gönderilsin mi?`) && void gonder(k)}>Şimdi Gönder</button>
                      <button onClick={() => { setHata(''); setDuzen({ id: k.id, v: yerel(new Date(k.ileri_tarih)), oto: k.ileri_otomatik }) }}>Tarihi Değiştir</button>
                      <button className="sil" onClick={() => confirm(`${ad} siparişi (fiş ${k.fis_no}) iptal edilsin mi?`) && void guncelle(k, { durum: 'iptal' })}>İptal Et</button></>}
                  </div>
                </section>)
            })}
          </div>
  )
}

// Üst menüdeki düğme: hangi sayfada olunursa olunsun bekleyenler listesini açar
export function IleriDugme({ ikon, tikla }: { ikon: ReactNode; tikla: () => void }) {
  const [acik, setAcik] = useState(false)
  const sayi = useIleriListe().liste?.length ?? 0
  return <>
    <button onClick={() => { tikla(); setAcik(true) }} title="Bekleyen ileri tarihli siparişler">{ikon}<span>İleri Tarihli{sayi > 0 && <i className="menu-sayi">{sayi}</i>}</span></button>
    {acik && <IleriCerceve baslik="İleri Tarihli Siparişler" kapat={() => setAcik(false)} sutun={ileriSutun(sayi)} alt={<footer><button className="it-vazgec" onClick={() => setAcik(false)}>Kapat</button></footer>}><IleriListe /></IleriCerceve>}
  </>
}
