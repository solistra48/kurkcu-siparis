import { acikSemt } from '../lib/useSiparis'
import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import Tel from './Tel'
import { telefonGoster, telefonYaz, adSoyad, hataMetni } from '../lib/format'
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


export function AdresPencere({ musteri, adres, kapat, kaydedildi }: { musteri: Musteri; adres: Adres | null; kapat: () => void; kaydedildi: (id: number) => void }) {
  const [semtler, setSemtler] = useState<{ id: number; ad: string; aktif?: boolean }[]>([])
  const [f, setF] = useState({ tip: adres?.tip ?? '', metin: adres?.metin ?? '', tarif: adres?.tarif ?? '', semt_id: String(adres?.semt?.id ?? ''), varsayilan: adres?.varsayilan ?? musteri.adresler.length === 0 })
  const eskiBilgi = adres && !adres.metin?.trim() ? [adres.apartman, adres.dis_kapi && `No ${adres.dis_kapi}`, adres.ic_kapi && `Daire ${adres.ic_kapi}`].filter(Boolean).join(' · ') : '' // adres satırı boş eski kayıt
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)

  useEffect(() => {
    sb.from('semt').select('id, ad, aktif').order('ad').then(({ data }) => setSemtler(data ?? []))
  }, [])

  const kaydet = async () => {
    setBekle(true); setHata('')
    const semt = Number(f.semt_id) || null
    const kayit = { musteri_id: musteri.id, tip: f.tip.trim().toLocaleUpperCase('tr-TR') || null, metin: f.metin.trim() || null, tarif: f.tarif.trim() || null,
      semt_id: semt, ...(adres && adres.semt?.id !== semt ? { mahalle_id: null, sokak_id: null } : {}), varsayilan: f.varsayilan }
    if (f.varsayilan) await sb.from('adres').update({ varsayilan: false }).eq('musteri_id', musteri.id)
    const r = adres ? await sb.from('adres').update(kayit).eq('id', adres.id).select('id').single() : await sb.from('adres').insert(kayit).select('id').single()
    setBekle(false)
    if (r.error) { hataKaydet(r.error); setHata(hataMetni(r.error)); return }
    kaydedildi(r.data.id)
  }
  const kutu = (k: 'tip' | 'metin' | 'tarif', etiket: string, ek?: React.InputHTMLAttributes<HTMLInputElement>) =>
    <label className="alan" style={{ flex: 1 }}>{etiket}<input className="giris-kutu" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...ek} /></label>
  return (
    <Pencere baslik={adres ? 'Adres düzenle' : 'Yeni adres'} kapat={kapat}>
      <div style={{ display: 'flex', gap: 8 }}>{kutu('tip', 'Adres tipi', { placeholder: 'EV, İŞ, LOJMAN…', autoFocus: true })}</div>
      {kutu('metin', 'Adres', { placeholder: 'ÖRNEK MAH. 12. SOKAK NO:3/4' })}
      {eskiBilgi && <div className="soluk">Eski kayıttaki bilgi: {eskiBilgi}</div>}
      {kutu('tarif', 'Tarif')}
      <label className="alan">SEMT
        <select className="giris-kutu" value={f.semt_id} onChange={(e) => setF({ ...f, semt_id: e.target.value })}><option value="">—</option>{acikSemt(semtler, f.semt_id).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</select>
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={f.varsayilan} onChange={(e) => setF({ ...f, varsayilan: e.target.checked })} /> Varsayılan adres</label>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button className="dugme" onClick={kapat}>Vazgeç</button><button className="dugme ana" disabled={bekle} onClick={kaydet}>Kaydet</button></div>
    </Pencere>
  )
}

export function TelefonPencere({ musteri, kapat, degisti }: { musteri: Musteri; kapat: () => void; degisti: () => void }) {
  const [yeni, setYeni] = useState('')
  const [hata, setHata] = useState('')
  const islem = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setHata(''); degisti() } }
  const ekle = async () => {
    const n = yeni.replace(/\D/g, '')
    if (!/^0\d{10}$/.test(n)) return setHata('Numara 11 haneli olmalı (0 ile başlayan).')
    await islem(sb.from('musteri_telefon').insert({ numara: n, musteri_id: musteri.id, ana: musteri.telefonlar.length === 0 }))
    setYeni('')
  }
  return (
    <Pencere baslik={`Telefonlar · ${adSoyad(musteri)}`} kapat={kapat}>
      <table className="liste"><tbody>
        {musteri.telefonlar.map((t) => (
          <tr key={t.numara}><td><b><Tel no={t.numara} /></b> {t.ana && <span className="etiket mavi">ana</span>}</td>
            <td className="sag" style={{ whiteSpace: 'nowrap' }}>
              {!t.ana && <button className="dugme" style={{ padding: '3px 8px', fontSize: 12 }} onClick={async () => {
                await sb.from('musteri_telefon').update({ ana: false }).eq('musteri_id', musteri.id)
                islem(sb.from('musteri_telefon').update({ ana: true }).eq('musteri_id', musteri.id).eq('numara', t.numara))
              }}>Ana Yap</button>}{' '}
              <button className="dugme" style={{ padding: '3px 8px', fontSize: 12, color: 'var(--kirmizi)' }} onClick={() => confirm(`${telefonGoster(t.numara)} silinsin mi?`) && islem(sb.from('musteri_telefon').delete().eq('musteri_id', musteri.id).eq('numara', t.numara))}>Sil</button>
            </td></tr>
        ))}
        {musteri.telefonlar.length === 0 && <tr><td className="soluk">Kayıtlı telefon yok.</td></tr>}
      </tbody></table>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="giris-kutu" inputMode="tel" placeholder="Yeni numara: 0532 123 45 67" value={yeni} onChange={(e) => setYeni(telefonYaz(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && ekle()} autoFocus />
        <button className="dugme ana" onClick={ekle}>Ekle</button>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
    </Pencere>
  )
}
