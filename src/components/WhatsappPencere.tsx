import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { adSoyad, hataMetni, telefonGoster, telefonYaz, tl } from '../lib/format'
import type { Musteri } from '../lib/useSiparis'
import { Pencere } from './MusteriIslemleri'

type Mesaj = { id: number; ad: string; metin: string; sira: number }
const cepMi = (n: string) => /^05\d{9}$/.test(n)
const duz = (n: string) => n.replace(/\D/g, '').replace(/^(00)?90(?=5\d{9}$)/, '0').replace(/^(?=5\d{9}$)/, '0')

// Müşterinin sohbetini bilgisayardaki WhatsApp uygulamasında açar. Mesaj yazılı gelir, göndermeyi kullanıcı yapar.
export default function WhatsappPencere({ musteri, arayan, aranan, toplam, yonetici, kapat, degisti }: { musteri: Musteri; arayan: string | null; aranan: string; toplam: number; yonetici: boolean; kapat: () => void; degisti: () => void }) {
  const [ek, setEk] = useState<string[]>([]) // bu pencerede eklenen numaralar
  // Önce müşteriyi bulmak için yazılan numara, sonra bizi arayan (bu müşteride kayıtlıysa), sonra ana numara.
  // Kayıtlı olmayan arayan en sonda durur: kutuda sonradan başka müşteri açılmış olabilir, mesaj yanlış kişiye gitmesin.
  const kayitli = [...musteri.telefonlar].sort((a, b) => Number(b.ana) - Number(a.ana)).map((t) => duz(t.numara)), arayanNo = arayan ? duz(arayan) : ''
  const cepler = [...new Set([kayitli.find((n) => aranan.length >= 4 && n.includes(aranan)) ?? '', kayitli.includes(arayanNo) ? arayanNo : '', ...kayitli, arayanNo])].filter(cepMi).concat(ek).filter((n, i, l) => l.indexOf(n) === i)
  const [numara, setNumara] = useState(cepler[0] ?? '')
  const [yeni, setYeni] = useState<string | null>(cepler.length ? null : '') // null = ekleme kutusu kapalı
  const [bekle, setBekle] = useState(false)
  const [mesajlar, setMesajlar] = useState<Mesaj[] | null>(null)
  const [secili, setSecili] = useState<number | null>(null)
  const [metin, setMetin] = useState('')
  const [duzenle, setDuzenle] = useState(false)
  const [hata, setHata] = useState('')
  const yukle = useCallback(() => {
    sb.from('whatsapp_mesaj').select('id, ad, metin, sira').order('sira').order('id').then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)); setMesajlar([]) } else setMesajlar((data ?? []) as Mesaj[])
    })
  }, [])
  useEffect(yukle, [yukle])
  // Ekranda sipariş yoksa tutarın geçtiği satır hiç yazılmaz
  const doldur = (m: string) => m.split('\n').filter((x) => toplam > 0 || !x.includes('{tutar}')).join('\n').replaceAll('{ad}', adSoyad(musteri)).replaceAll('{tutar}', tl(toplam)).trim()
  const eksik = metin.includes('(buraya')
  const kilit = eksik || !numara || yeni != null // yazılan numara onaylanmadan eski numaraya gitmesin
  const sec = (m: Mesaj | null) => { setSecili(m?.id ?? null); setMetin(m ? doldur(m.metin) : '') }
  const kaydet = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setHata(''); yukle() } }
  const numaraEkle = async (sakla: boolean) => {
    const n = telefonYaz(yeni ?? '').replace(/\D/g, '')
    if (!/^0\d{10}$/.test(n)) return setHata('Numara eksik ya da fazla. Örnek: 0532 123 45 67')
    if (sakla && !musteri.telefonlar.some((x) => duz(x.numara) === n)) {
      setBekle(true)
      const { error } = await sb.from('musteri_telefon').insert({ numara: n, musteri_id: musteri.id, ana: musteri.telefonlar.length === 0 })
      setBekle(false)
      if (error) { hataKaydet(error); return setHata(hataMetni(error)) }
      degisti()
    }
    setHata(''); setEk((x) => [...x, n]); setNumara(n); setYeni(null)
  }
  const sorgu = `phone=90${numara.slice(1)}${metin.trim() ? `&text=${encodeURIComponent(metin.trim())}` : ''}`

  return (
    <Pencere genis baslik={`WhatsApp · ${adSoyad(musteri)}`} kapat={kapat}>
      {duzenle ? <>
          {(mesajlar ?? []).map((m) => (
            <div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input className="giris-kutu" style={{ width: 150, flexShrink: 0 }} defaultValue={m.ad} aria-label="Düğme adı" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== m.ad && kaydet(sb.from('whatsapp_mesaj').update({ ad: e.target.value.trim() }).eq('id', m.id))} />
              <textarea className="giris-kutu" rows={7} defaultValue={m.metin} aria-label={`${m.ad} metni`} onBlur={(e) => e.target.value !== m.metin && kaydet(sb.from('whatsapp_mesaj').update({ metin: e.target.value }).eq('id', m.id))} />
              <button className="dugme" style={{ color: 'var(--kirmizi)' }} onClick={() => confirm(`"${m.ad}" mesajı silinsin mi?`) && kaydet(sb.from('whatsapp_mesaj').delete().eq('id', m.id))}>Sil</button>
            </div>
          ))}
          <small className="soluk">Kutudan çıkınca kaydedilir. Mesajda {'{ad}'} müşterinin adı, {'{tutar}'} ekrandaki siparişin toplamı olur.</small>
          {hata && <div className="uyari kirmizi">{hata}</div>}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <button className="dugme" onClick={() => kaydet(sb.from('whatsapp_mesaj').insert({ ad: 'Yeni mesaj', metin: '', sira: 100 }))}>+ Yeni Mesaj</button>
            <button className="dugme ana" onClick={() => { sec(null); setDuzenle(false) }}>Tamam</button>
          </div>
        </> : <>
          {cepler.length > 0 && <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <label className="alan" style={{ flex: 1 }}>NUMARA
              <select className="giris-kutu" value={numara} onChange={(e) => setNumara(e.target.value)} aria-label="Numara">{cepler.map((n) => <option key={n} value={n}>{telefonGoster(n)}{arayanNo === n ? (kayitli.includes(n) ? ' · arayan' : ' · arayan, bu müşteride kayıtlı değil') : ''}</option>)}</select>
            </label>
            {yeni == null && <button className="dugme" onClick={() => setYeni('')}>+ Başka Numara</button>}
          </div>}
          {yeni != null && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input className="giris-kutu" style={{ flex: '1 1 180px' }} inputMode="tel" autoFocus aria-label="Yeni numara" placeholder="Yeni numara: 0532 123 45 67" value={yeni} onChange={(e) => setYeni(telefonYaz(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter' && !bekle) void numaraEkle(true) }} />
            <button className="dugme ana" disabled={bekle} onClick={() => numaraEkle(true)}>Müşteriye Kaydet</button>
            <button className="dugme" disabled={bekle} onClick={() => numaraEkle(false)}>Sadece Bu Sefer</button>
            {cepler.length > 0 && <button className="dugme" onClick={() => { setYeni(null); setHata('') }}>Vazgeç</button>}
          </div>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className={`dugme ${secili == null ? 'koyu' : ''}`} onClick={() => sec(null)}>Boş Sohbet</button>
            {(mesajlar ?? []).map((m) => <button key={m.id} className={`dugme ${secili === m.id ? 'koyu' : ''}`} onClick={() => sec(m)}>{m.ad}</button>)}
            {yonetici && <button className="dugme" style={{ marginLeft: 'auto' }} onClick={() => setDuzenle(true)}>✎ Mesajları Düzenle</button>}
          </div>
          <label className="alan">MESAJ<textarea className="giris-kutu" rows={9} value={metin} onChange={(e) => setMetin(e.target.value)} placeholder="Boş bırakırsanız sadece sohbet açılır" aria-label="Mesaj" /></label>
          {eksik && <div className="uyari kirmizi">Bu mesajda doldurulmamış yer var. "Mesajları düzenle"den IBAN ve hesap adını bir kez yazın.</div>}
          {hata && <div className="uyari kirmizi">{hata}</div>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <a className="soluk kucuk" onClick={(e) => { if (kilit) e.preventDefault() }} href={`https://web.whatsapp.com/send?${sorgu}`} target="_blank" rel="noreferrer" style={{ marginRight: 'auto' }}>Uygulama açılmazsa WhatsApp Web'de aç</a>
            <a className="dugme ana" aria-disabled={kilit} onClick={(e) => { if (kilit) e.preventDefault() }} style={{ background: '#128C4A', borderColor: '#128C4A', textDecoration: 'none', opacity: kilit ? 0.5 : 1 }} href={`whatsapp://send?${sorgu}`}>WhatsApp'ta aç</a>
          </div>
          <small className="soluk">Mesaj yazılı gelir, göndermek için WhatsApp'ta Enter'a basın.</small>
        </>}
    </Pencere>
  )
}
