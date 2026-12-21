import { useEffect, useRef, useState, type ReactNode } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, saat, tarih } from '../lib/format'
import { ileriYenile, useIleriListe, type IleriKayit as Kayit } from '../lib/ileriListe'
import { gecmis, gunAdi, para, yerel } from '../lib/ileriSaat'
import './ileri.css'

// İleri tarihli pencerelerinin çerçevesi: Esc, × ve dışarı tıklama kapatır
export function IleriCerceve({ baslik, kapat, mesgul = false, alt, children }: { baslik: string; kapat: () => void; mesgul?: boolean; alt: ReactNode; children: ReactNode }) {
  const son = useRef(kapat)
  useEffect(() => { son.current = mesgul ? () => {} : kapat })
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); son.current() } }
    addEventListener('keydown', t, true); return () => removeEventListener('keydown', t, true)
  }, [])
  return (
    <div className="pencere-arka" onPointerDown={(e) => { if (e.target === e.currentTarget) son.current() }}>
      <div className="it" role="dialog" aria-label={baslik}>
        <header><h2><span>⏰</span> {baslik}</h2><button onClick={kapat} disabled={mesgul} aria-label="Kapat">×</button></header>
        <div className="it-govde">{children}</div>
        {alt}
      </div>
    </div>
  )
}

// Bekleyen siparişler: tarihi değiştirme, hemen gönderme, iptal
export default function IleriListe() {
  const { liste, hata: yukHata } = useIleriListe()
  const [duzen, setDuzen] = useState<{ id: number; v: string } | null>(null)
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
    void guncelle(k, { ileri_tarih: new Date(duzen.v).toISOString() })
  }
  return (
    <div className="it-liste">
            {(hata || yukHata) && <div className="it-hata" role="alert">{hata || yukHata}</div>}
            {!liste && !yukHata && <p className="it-bos">Yükleniyor…</p>}
            {liste && !liste.length && <p className="it-bos">Bekleyen ileri tarihli sipariş yok.</p>}
            {liste?.map((k) => { const ad = adSoyad(k.musteri ?? {}); return (
              <section key={k.id} className="it-ozet">
                <div className="it-kbas"><div className="it-ad"><b>{ad}</b> fiş {k.fis_no}</div><span className="it-zmn">{k.mola_bekliyor ? '🍽 Yemek molası bitince' : <><b>{tarih(k.ileri_tarih)} {saat(k.ileri_tarih)}</b> {gunAdi(k.ileri_tarih)}</>}</span></div>
                {k.satirlar.map((x, i) => <div key={i} className="it-urun"><b>{Number(x.adet)} x</b><span>{x.urun?.ad}</span><span>{para(Number(x.adet) * Number(x.birim_fiyat))}</span></div>)}
                <div className="it-bilgi">Plasiyer: {k.plasiyer ? <b>{k.plasiyer.ad.toLocaleUpperCase('tr-TR')}</b> : <b className="yok">SEÇİLMEDİ</b>} · Toplam: <b>{para(k.satirlar.reduce((t, x) => t + Number(x.adet) * Number(x.birim_fiyat), 0))}</b></div>
                {k.notlar && <div className="it-not"><span>📝</span> {k.notlar}</div>}
                <div className="it-tus">
                  {duzen?.id === k.id ? <>
                    <input type="datetime-local" className="it-tarih" aria-label="Yeni tarih" value={duzen.v} onChange={(e) => setDuzen({ id: k.id, v: e.target.value })} />
                    <button className="it-hap acik" onClick={() => tarihKaydet(k)}>Kaydet</button><button className="it-hap" onClick={() => setDuzen(null)}>Vazgeç</button>
                  </> : <>
                    {!k.mola_bekliyor && <label><input type="checkbox" checked={k.ileri_otomatik} onChange={(e) => void guncelle(k, { ileri_otomatik: e.target.checked })} /> ⚡ Otomatik gönder</label>}
                    <button className="it-hap" onClick={() => { setHata(''); setDuzen({ id: k.id, v: yerel(new Date(k.ileri_tarih)) }) }}>Tarihi değiştir</button>
                    <button className="it-hap acik" onClick={() => confirm(`${ad} siparişi hemen plasiyere gönderilsin mi?`) && void gonder(k)}>Şimdi gönder</button>
                    <button className="it-hap sil" onClick={() => confirm(`${ad} siparişi (fiş ${k.fis_no}) iptal edilsin mi?`) && void guncelle(k, { durum: 'iptal' })}>İptal</button>
                  </>}
                </div>
              </section>) })}
          </div>
  )
}

// Üst menüdeki düğme: hangi sayfada olunursa olunsun bekleyenler listesini açar
export function IleriDugme({ ikon, tikla }: { ikon: ReactNode; tikla: () => void }) {
  const [acik, setAcik] = useState(false)
  const sayi = useIleriListe().liste?.length ?? 0
  return <>
    <button onClick={() => { tikla(); setAcik(true) }} title="Bekleyen ileri tarihli siparişler">{ikon}<span>İleri tarihli{sayi > 0 && <i className="menu-sayi">{sayi}</i>}</span></button>
    {acik && <IleriCerceve baslik="İleri Tarihli Siparişler" kapat={() => setAcik(false)} alt={<footer><button className="it-vazgec" onClick={() => setAcik(false)}>Kapat</button></footer>}><IleriListe /></IleriCerceve>}
  </>
}
