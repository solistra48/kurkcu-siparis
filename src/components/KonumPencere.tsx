import { useEffect, useRef, useState } from 'react'
import { oku, yaz } from '../lib/depoKuyruk'
import { sigdir, surukle, type Cerceve } from '../lib/konum'
import { hataMetni } from '../lib/format'
import { sb, hataKaydet } from '../lib/supabase'
import { baglantiMi, haritaGom, haritaSayfasi, konumTuru, konumYazisi, koordinatBul, teyitEden } from '../lib/yolTarifi'
import type { Adres } from '../lib/useSiparis'
import './konum.css'

const KENARLAR = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const TUR = { teyitli: ['✓ Teyitli', 'yesil'], deneme: ['Kaydedilmedi', 'turuncu'], sokak: ['Adresten bulundu', 'mavi'], bina: ['Bina adından · yaklaşık', 'turuncu'], yaklasik: ['Yaklaşık', 'turuncu'] } as const
const ilkYer = (): Cerceve => ({ w: 460, h: 380, x: innerWidth - 480, y: innerHeight - 485 })

// Adresi haritada gösteren pencere: başlığından taşınır, bütün kenar ve köşelerinden büyütülür; arkada sipariş yazılmaya devam eder
export default function KonumPencere({ adres, musteriVar, adresSor, yazimDegisti, degisti, sec, kapat }: { adres: Adres | null; musteriVar: boolean; adresSor: boolean; yazimDegisti: boolean; degisti: () => void; sec: () => void; kapat: () => void }) {
  const [c, setC] = useState(() => sigdir(oku<Cerceve>('konumYer') ?? ilkYer(), innerWidth, innerHeight))
  const [tam, setTam] = useState(false)
  const [uydu, setUydu] = useState(() => oku<boolean>('konumUydu') ?? false)
  const [tutuyor, setTutuyor] = useState(false)
  const bas = useRef<{ yon: string; x: number; y: number; c: Cerceve } | null>(null)
  const cerceve = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const f = () => setC((x) => sigdir(x, innerWidth, innerHeight))
    addEventListener('resize', f); return () => removeEventListener('resize', f)
  }, [])
  const tut = (yon: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button || (tam && yon === 'tasi') || (e.target as HTMLElement).closest('button, a')) return
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId)
      bas.current = { yon, x: e.clientX, y: e.clientY, c }; setTutuyor(true)
    },
    onPointerMove: (e: React.PointerEvent) => { const b = bas.current; if (b) setC(surukle(b.c, b.yon, e.clientX - b.x, e.clientY - b.y, innerWidth, innerHeight)) },
    onLostPointerCapture: () => { if (!bas.current) return; bas.current = null; setTutuyor(false); yaz('konumYer', c) },
  })
  // Haritaya tıklayınca klavye haritada kalmasın: fare haritadan çıkar çıkmaz F2, F9 gibi kısayollar yine siparişte çalışır
  useEffect(() => {
    const f = () => { if (cerceve.current && document.activeElement === cerceve.current) { cerceve.current.blur(); window.focus() } }
    addEventListener('pointermove', f, true); return () => removeEventListener('pointermove', f, true)
  }, [])
  const yer = adres && { enlem: adres.enlem, boylam: adres.boylam, adres: adres.metin, mahalle: adres.mahalle?.ad, semt: adres.semt?.ad, konum_arama: adres.konum_arama, konum_kaynak: adres.konum_kaynak, konum_tarihi: adres.konum_tarihi, konum_eden: adres.konum_eden }
  const kayitli = !!adres && !!(adres.enlem || adres.konum_arama)
  // Kutuya yazılan yer; adres değişince ya da kaydedilince boşalır, harita yine adresin kendi yerini gösterir
  const anahtar = `${adres?.id}/${adres?.metin}/${adres?.enlem}/${adres?.boylam}/${adres?.konum_arama}`
  const [yazilan, setYazilan] = useState<{ a: string; v: string } | null>(null)
  const [bakilan, setBakilan] = useState<{ a: string; v: string } | null>(null)
  const [hata, setHata] = useState<{ a: string; v: string } | null>(null)
  const [bekle, setBekle] = useState(false)
  const asil = yer ? konumYazisi(yer) : ''
  const yazi = yazilan?.a === anahtar ? yazilan.v : asil
  const deneme = bakilan?.a === anahtar && bakilan.v !== asil ? bakilan.v : null
  const goruntu = !yer || deneme == null ? yer : { ...yer, ...(koordinatBul(deneme) ?? { enlem: null, boylam: null, konum_arama: deneme }) }
  const tur = yer && (deneme != null ? 'deneme' as const : konumTuru(yer))
  const bak = () => {
    const v = yazi.trim(), k = koordinatBul(v)
    if (!v) { setYazilan(null); setBakilan(null); setHata(null); return }
    if (!k && baglantiMi(v)) return setHata({ a: anahtar, v: 'Bu bağlantıdan yer okunamadı. Google Haritalar\'da yere sağ tıklayıp en üstteki sayılara basın, sonra buraya yapıştırın.' })
    const y = k ? `${k.enlem},${k.boylam}` : v
    setHata(null); setYazilan({ a: anahtar, v: y }); setBakilan({ a: anahtar, v: y })
  }
  const yazKonum = async (sil: boolean) => {
    if (!adres || bekle) return
    if (sil ? !confirm('Bu adresin kayıtlı konumu silinsin mi?') : adres.enlem && !confirm(`${adres.konum_kaynak === 'plasiyer' ? 'Plasiyerin kapıda kaydettiği konumun' : 'Kayıtlı konumun'} yerine haritadaki yer yazılsın mı?`)) return
    const v = deneme ?? asil, k = koordinatBul(v)
    setBekle(true)
    const { error } = await sb.rpc('adres_konum_teyit', sil ? { p_adres: adres.id } : k ? { p_adres: adres.id, p_enlem: k.enlem, p_boylam: k.boylam } : { p_adres: adres.id, p_arama: v })
    setBekle(false)
    if (error) { hataKaydet(error); setHata({ a: anahtar, v: `Konum kaydedilemedi: ${hataMetni(error)}` }); return }
    setHata(null); degisti()
  }
  const goster = !!goruntu && !!tur && !adresSor
  const src = goster ? haritaGom(goruntu, uydu) : ''
  return (
    <section className={`konum ${tutuyor ? 'tutuyor' : ''}`} aria-label="Adresin konumu" style={tam ? { inset: 8 } : { left: c.x, top: c.y, width: c.w, height: c.h }}>
      <header {...tut('tasi')} onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button, a')) setTam(!tam) }}>
        <b>📍 Konum</b>
        {goster && <span className={`etiket ${TUR[tur][1]}`}>{TUR[tur][0]}</span>}
        <span className="konum-bos" />
        {goster && <button onClick={() => { setUydu(!uydu); yaz('konumUydu', !uydu) }}>{uydu ? 'Harita' : 'Uydu'}</button>}
        {goster && <a href={haritaSayfasi(goruntu)} target="_blank" rel="noreferrer" title="Google Haritalar'da aç">Google'da Aç</a>}
        <button onClick={() => setTam(!tam)} title={tam ? 'Eski boyuna getir' : 'Ekranı kapla'} aria-label={tam ? 'Eski boyuna getir' : 'Ekranı kapla'}>{tam ? '❐' : '□'}</button>
        <button className="konum-kapat" onClick={kapat} title="Kapat" aria-label="Konum penceresini kapat">✕</button>
      </header>
      {adres && !adresSor && <div className="konum-adres" title={adres.metin ?? ''}>{adres.metin?.trim() || adres.semt?.ad || 'Adres yazılmamış'}</div>}
      {goster && <div className="konum-ara">
        <input aria-label="Haritada aranan yer" title="Yer yanlışsa düzeltip Enter'a basın. Google Haritalar'dan kopyalanan sayılar da yapıştırılabilir." value={yazi} onChange={(e) => setYazilan({ a: anahtar, v: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); bak() } if (e.key === 'Escape') { e.stopPropagation(); setYazilan(null); setBakilan(null); setHata(null) } }} />
        {yazi.trim() !== (deneme ?? asil) ? <button className="k-btn mavi" onClick={bak}>Haritada Bak</button>
          : kayitli && deneme == null ? <button className="k-btn beyaz" disabled={bekle} onClick={() => void yazKonum(true)}>Teyidi Kaldır</button>
            : <button className="k-btn yesil" disabled={bekle || yazimDegisti} title={yazimDegisti ? 'Önce adresi kaydedin' : 'Plasiyerin yol tarifi buraya gider'} onClick={() => void yazKonum(false)}>{bekle ? '…' : '✓ Doğru, Kaydet'}</button>}
      </div>}
      {goster && deneme == null && teyitEden(yer) && <div className="konum-eden">✓ Teyit eden: <b>{teyitEden(yer)}</b></div>}
      {hata?.a === anahtar && <div className="konum-hata" role="alert">{hata.v}</div>}
      <div className="konum-govde">
        {goster ? <iframe key={src} ref={cerceve} src={src} title="Harita" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
          : adresSor ? <p>Müşterinin birden çok adresi var.<button className="k-btn turuncu" onClick={sec}>Adres Seçin</button></p>
            : <p>{musteriVar ? 'Bu müşterinin adresi yazılmamış.' : 'Müşteri açılınca adresi burada görünür.'}</p>}
      </div>
      {!tam && KENARLAR.map((k) => <i key={k} className={`konum-kenar ${k}`} {...tut(k)} />)}
    </section>
  )
}
