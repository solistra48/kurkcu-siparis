import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, tarih, saat, telefonGoster, adSoyad, hataMetni } from '../lib/format'
import type { Adres, Musteri } from '../lib/useSiparis'

export function Pencere({ baslik, kapat, genis, children }: { baslik: string; kapat: () => void; genis?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); kapat() } }
    addEventListener('keydown', t, true)
    return () => removeEventListener('keydown', t, true)
  }, [kapat])
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={genis ? { maxWidth: 860 } : undefined} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={baslik}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 18 }}>{baslik}</h2><button className="dugme" onClick={kapat}>Kapat</button>
        </div>
        {children}
      </div>
    </div>
  )
}

type Hareket = { zaman: string; islem: string; aciklama: string | null; borc: number; alacak: number; bakiye: number; belge: string | null }

export function EkstrePencere({ musteri, kapat }: { musteri: Musteri; kapat: () => void }) {
  const [satirlar, setSatirlar] = useState<Hareket[] | null>(null)
  const [hata, setHata] = useState('')
  useEffect(() => {
    sb.rpc('musteri_ekstre', { p_musteri: musteri.id }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)) } else setSatirlar((data ?? []) as Hareket[])
    })
  }, [musteri.id])
  const son = satirlar?.[satirlar.length - 1]
  return (
    <Pencere baslik={`Hesap ekstresi · ${adSoyad(musteri)}`} kapat={kapat} genis>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!satirlar ? <span className="soluk">Yükleniyor…</span> : satirlar.length === 0 ? <span className="soluk">Bu müşterinin yeni sistemde hareketi yok. MAVA'daki eski hareketler henüz aktarılmadı.</span> : (
        <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
          <table className="liste">
            <thead><tr><th>Tarih</th><th>İşlem</th><th>Açıklama</th><th>Belge</th><th className="sag">Borç</th><th className="sag">Alacak</th><th className="sag">Bakiye</th></tr></thead>
            <tbody>{satirlar.map((h, i) => (
              <tr key={i}><td style={{ whiteSpace: 'nowrap' }}>{tarih(h.zaman)} {saat(h.zaman)}</td><td>{h.islem}</td><td>{h.aciklama}</td><td>{h.belge}</td>
                <td className="sag">{Number(h.borc) ? tl(h.borc) : ''}</td><td className="sag" style={{ color: 'var(--yesil)' }}>{Number(h.alacak) ? tl(h.alacak) : ''}</td>
                <td className="sag" style={{ fontWeight: 700 }}>{tl(h.bakiye)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {son && <div className="toplam"><span>Güncel bakiye</span><b style={{ color: Number(son.bakiye) > 0 ? 'var(--kirmizi)' : 'var(--yesil)' }}>{tl(son.bakiye)}</b></div>}
      <span className="soluk kucuk">Satışlar borç, tahsilatlar alacak olarak yazılır. Artı bakiye müşterinin borcudur.</span>
    </Pencere>
  )
}

export function AdresPencere({ musteri, adres, kapat, kaydedildi }: { musteri: Musteri; adres: Adres | null; kapat: () => void; kaydedildi: (id: number) => void }) {
  const [semtler, setSemtler] = useState<{ id: number; ad: string }[]>([])
  const [mahalleler, setMahalleler] = useState<{ id: number; ad: string }[]>([])
  const [sokaklar, setSokaklar] = useState<{ id: number; ad: string }[]>([])
  const [f, setF] = useState({ tip: adres?.tip ?? '', metin: adres?.metin ?? '', tarif: adres?.tarif ?? '', apartman: adres?.apartman ?? '', dis_kapi: adres?.dis_kapi ?? '', ic_kapi: adres?.ic_kapi ?? '', semt_id: '', mahalle_id: '', sokak_id: '', varsayilan: adres?.varsayilan ?? musteri.adresler.length === 0 })
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)

  useEffect(() => {
    sb.from('semt').select('id, ad').order('ad').then(({ data }) => setSemtler(data ?? []))
    if (adres) sb.from('adres').select('semt_id, mahalle_id, sokak_id').eq('id', adres.id).single()
      .then(({ data }) => data && setF((x) => ({ ...x, semt_id: String(data.semt_id ?? ''), mahalle_id: String(data.mahalle_id ?? ''), sokak_id: String(data.sokak_id ?? '') })))
  }, [adres])
  useEffect(() => { if (f.semt_id) sb.from('mahalle').select('id, ad').eq('semt_id', Number(f.semt_id)).order('ad').then(({ data }) => setMahalleler(data ?? [])); else setMahalleler([]) }, [f.semt_id])
  useEffect(() => { if (f.mahalle_id) sb.from('sokak').select('id, ad').eq('mahalle_id', Number(f.mahalle_id)).order('ad').then(({ data }) => setSokaklar(data ?? [])); else setSokaklar([]) }, [f.mahalle_id])

  const kaydet = async () => {
    setBekle(true); setHata('')
    const kayit = { musteri_id: musteri.id, tip: f.tip.trim().toLocaleUpperCase('tr-TR') || null, metin: f.metin.trim() || null, tarif: f.tarif.trim() || null,
      apartman: f.apartman.trim() || null, dis_kapi: f.dis_kapi.trim() || null, ic_kapi: f.ic_kapi.trim() || null,
      semt_id: Number(f.semt_id) || null, mahalle_id: Number(f.mahalle_id) || null, sokak_id: Number(f.sokak_id) || null, varsayilan: f.varsayilan }
    if (f.varsayilan) await sb.from('adres').update({ varsayilan: false }).eq('musteri_id', musteri.id)
    const r = adres ? await sb.from('adres').update(kayit).eq('id', adres.id).select('id').single() : await sb.from('adres').insert(kayit).select('id').single()
    setBekle(false)
    if (r.error) { hataKaydet(r.error); setHata(hataMetni(r.error)); return }
    kaydedildi(r.data.id)
  }
  const kutu = (k: 'tip' | 'metin' | 'tarif' | 'apartman' | 'dis_kapi' | 'ic_kapi', etiket: string, ek?: React.InputHTMLAttributes<HTMLInputElement>) =>
    <label className="alan" style={{ flex: 1 }}>{etiket}<input className="giris-kutu" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...ek} /></label>
  const secim = (k: 'semt_id' | 'mahalle_id' | 'sokak_id', etiket: string, liste: { id: number; ad: string }[], sifirla: Partial<typeof f>) => (
    <label className="alan" style={{ flex: 1 }}>{etiket}
      <select className="giris-kutu" value={f[k]} onChange={(e) => setF({ ...f, ...sifirla, [k]: e.target.value })}>
        <option value="">—</option>{liste.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
      </select>
    </label>
  )
  return (
    <Pencere baslik={adres ? 'Adres düzenle' : 'Yeni adres'} kapat={kapat}>
      <div style={{ display: 'flex', gap: 8 }}>{kutu('tip', 'Adres tipi', { placeholder: 'EV, İŞ, LOJMAN…', autoFocus: true })}</div>
      {kutu('metin', 'Adres')}
      {kutu('tarif', 'Tarif')}
      <div style={{ display: 'flex', gap: 8 }}>
        {secim('semt_id', 'Semt', semtler, { mahalle_id: '', sokak_id: '' })}
        {secim('mahalle_id', 'Mahalle', mahalleler, { sokak_id: '' })}
        {secim('sokak_id', 'Sokak', sokaklar, {})}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>{kutu('apartman', 'Apartman')}{kutu('dis_kapi', 'Dış kapı')}{kutu('ic_kapi', 'İç kapı')}</div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={f.varsayilan} onChange={(e) => setF({ ...f, varsayilan: e.target.checked })} /> Varsayılan adres</label>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="dugme" onClick={kapat}>Vazgeç</button><button className="dugme ana" disabled={bekle} onClick={kaydet}>Kaydet</button></div>
    </Pencere>
  )
}

export function TelefonPencere({ musteri, kapat, degisti }: { musteri: Musteri; kapat: () => void; degisti: () => void }) {
  const [yeni, setYeni] = useState('')
  const [hata, setHata] = useState('')
  const [baska, setBaska] = useState<string>('')
  const duzelt = (n: string) => n.replace(/\D/g, '').replace(/^90(?=\d{10}$)/, '').replace(/^(?=[1-9]\d{9}$)/, '0')
  const islem = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setHata(''); degisti() } }
  const ekle = async () => {
    const n = duzelt(yeni)
    if (!/^0\d{10}$/.test(n)) return setHata('Numara 11 haneli olmalı (0 ile başlayan).')
    const { data } = await sb.from('musteri_telefon').select('musteri:musteri(ad, soyad)').eq('numara', n).neq('musteri_id', musteri.id)
    setBaska(data?.length ? `Bu numara ${data.length} başka müşteride de kayıtlı: ${data.map((d) => adSoyad((d as unknown as { musteri: { ad: string; soyad: string } }).musteri)).join(', ')}` : '')
    await islem(sb.from('musteri_telefon').insert({ numara: n, musteri_id: musteri.id, ana: musteri.telefonlar.length === 0 }))
    setYeni('')
  }
  return (
    <Pencere baslik={`Telefonlar · ${adSoyad(musteri)}`} kapat={kapat}>
      <table className="liste"><tbody>
        {musteri.telefonlar.map((t) => (
          <tr key={t.numara}><td><b>{telefonGoster(t.numara)}</b> {t.ana && <span className="etiket mavi">ana</span>}</td>
            <td className="sag" style={{ whiteSpace: 'nowrap' }}>
              {!t.ana && <button className="dugme" style={{ padding: '3px 8px', fontSize: 12 }} onClick={async () => {
                await sb.from('musteri_telefon').update({ ana: false }).eq('musteri_id', musteri.id)
                islem(sb.from('musteri_telefon').update({ ana: true }).eq('musteri_id', musteri.id).eq('numara', t.numara))
              }}>Ana yap</button>}{' '}
              <button className="dugme" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--kirmizi)' }} onClick={() => confirm(`${telefonGoster(t.numara)} silinsin mi?`) && islem(sb.from('musteri_telefon').delete().eq('musteri_id', musteri.id).eq('numara', t.numara))}>Sil</button>
            </td></tr>
        ))}
        {musteri.telefonlar.length === 0 && <tr><td className="soluk">Kayıtlı telefon yok.</td></tr>}
      </tbody></table>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="giris-kutu" inputMode="tel" placeholder="Yeni numara: 0532 123 45 67" value={yeni} onChange={(e) => setYeni(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ekle()} autoFocus />
        <button className="dugme ana" onClick={ekle}>Ekle</button>
      </div>
      {baska && <div className="uyari turuncu">{baska}</div>}
      {hata && <div className="uyari kirmizi">{hata}</div>}
    </Pencere>
  )
}
