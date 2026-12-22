import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { useUyariSesi } from '../lib/bildirim'
import { talepleriGetir, TALEP_DURUM, type Talep } from '../lib/talep'

type Depo = { id: number; ad: string; tur: string }
const gunIst = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)

export default function Talepler() {
  const [sekme, setSekme] = useState<'bekleyen' | 'gecmis'>('bekleyen')
  const [liste, setListe] = useState<Talep[] | null>(null)
  const [depolar, setDepolar] = useState<Depo[]>([])
  const [hata, setHata] = useState('')
  const yukle = useCallback(() => {
    talepleriGetir(sekme === 'bekleyen' ? { bekleyen: true } : { gun: 14 }).then(setListe, (e) => { hataKaydet(e); setHata(hataMetni(e)) })
  }, [sekme])
  useEffect(() => {
    yukle()
    const k = sb.channel('talepler-web').on('postgres_changes', { event: '*', schema: 'public', table: 'talep' }, () => yukle()).subscribe()
    return () => { sb.removeChannel(k) }
  }, [yukle])
  useEffect(() => { sb.from('depo').select('id, ad, tur').eq('aktif', true).eq('sayim_disi', false).neq('tur', 'plasiyer').order('id').then(({ data }) => setDepolar((data ?? []) as Depo[])) }, [])
  const uyarilar = useMemo(() => (!liste ? null : (sekme === 'bekleyen' ? liste : []).map((t) => ({ anahtar: `talep-${t.id}`, baslik: t.acil ? 'ACİL talep geldi' : 'Yeni talep geldi', metin: `${t.plasiyer?.ad ?? ''} · ${t.satirlar.map((s) => `${s.urun?.ad} ×${s.istenen}`).join(', ')}`.slice(0, 140) }))), [liste, sekme])
  useUyariSesi(uyarilar)
  const gorunen = (liste ?? []).slice().sort((a, b) => Number(b.acil) - Number(a.acil))
  return (
    <main className="sayfa" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 20, marginRight: 'auto' }}>Talepler</h1>
        <div className="secim" style={{ minWidth: 320 }}>
          <button className={sekme === 'bekleyen' ? 'acik' : ''} onClick={() => setSekme('bekleyen')}>Bekleyen</button>
          <button className={sekme === 'gecmis' ? 'acik' : ''} onClick={() => setSekme('gecmis')}>Son 14 gün</button>
        </div>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!liste ? <p>Yükleniyor…</p> : !gorunen.length ? <div className="kart"><p className="soluk">{sekme === 'bekleyen' ? 'Bekleyen talep yok. Yeni talep gelince burada görünür ve ses çıkar.' : 'Talep yok.'}</p></div>
        : gorunen.map((t) => sekme === 'bekleyen' ? <TalepKarti key={t.id} t={t} depolar={depolar} bitti={yukle} /> : <TalepOzet key={t.id} t={t} />)}
    </main>
  )
}

function TalepKarti({ t, depolar, bitti }: { t: Talep; depolar: Depo[]; bitti: () => void }) {
  const [kaynak, setKaynak] = useState<number | ''>(depolar.find((d) => d.tur === 'ana')?.id ?? '')
  const [adet, setAdet] = useState<Record<number, string>>(() => Object.fromEntries(t.satirlar.map((s) => [s.urun_id, String(s.istenen)])))
  const [mevcut, setMevcut] = useState<Record<number, number>>({})
  const [not, setNot] = useState('')
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  useEffect(() => { if (!kaynak && depolar.length) setKaynak(depolar.find((d) => d.tur === 'ana')?.id ?? '') }, [depolar, kaynak])
  useEffect(() => {
    if (!kaynak) return
    sb.rpc('depo_durum', { p_gun: gunIst(), p_depo: kaynak }).then(({ data }) =>
      setMevcut(Object.fromEntries(((data ?? []) as { urun_id: number; beklenen_dolu: number; beklenen_arizali: number }[]).map((x) => [x.urun_id, x.beklenen_dolu - x.beklenen_arizali]))))
  }, [kaynak])
  const karsila = async () => {
    if (!kaynak) { setHata('Hangi depodan gönderileceğini seçin.'); return }
    const satirlar = t.satirlar.map((s) => ({ urun_id: s.urun_id, adet: Math.max(0, Number(adet[s.urun_id]) || 0) }))
    const asan = t.satirlar.filter((s) => mevcut[s.urun_id] != null && (Number(adet[s.urun_id]) || 0) > mevcut[s.urun_id])
    if (asan.length && !confirm(`Kaynak depoda yeterli görünmüyor:\n${asan.map((s) => `${s.urun?.ad}: ${mevcut[s.urun_id]} var`).join('\n')}\n\nYine de gönderilsin mi?`)) return
    setBekle(true)
    const { error } = await sb.rpc('talep_karsila', { p_talep: t.id, p_kaynak: kaynak, p_satirlar: satirlar, p_not: not })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  const reddet = async () => {
    const sebep = prompt('Neden reddediliyor? (plasiyer görecek)')
    if (sebep == null) return
    const { error } = await sb.rpc('talep_sonuclandir', { p_talep: t.id, p_durum: 'reddedildi', p_not: sebep })
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  return (
    <div className="kart" style={{ borderLeft: `6px solid ${t.acil ? 'var(--kirmizi)' : 'var(--turuncu)'}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div><b style={{ fontSize: 16 }}>{t.plasiyer?.ad}</b> <span className="soluk">→ {t.depo?.ad} deposu · talep {t.id} · {tarih(t.zaman)} {saat(t.zaman)}</span></div>
        {t.acil && <span className="etiket kirmizi">ACİL</span>}
      </div>
      {t.notu && <div className="uyari">Not: {t.notu}</div>}
      <table className="liste">
        <thead><tr><th>Ürün</th><th style={{ textAlign: 'right' }}>İstenen</th><th style={{ textAlign: 'right' }}>Gönderilecek</th><th style={{ textAlign: 'right' }}>Kaynak depoda</th></tr></thead>
        <tbody>{t.satirlar.map((s) => {
          const g = Number(adet[s.urun_id]) || 0, m = mevcut[s.urun_id]
          return (
            <tr key={s.urun_id}>
              <td>{s.urun?.ad}</td><td style={{ textAlign: 'right' }}><b>{s.istenen}</b></td>
              <td style={{ textAlign: 'right' }}><input className="giris-kutu" style={{ width: 80, padding: '4px 6px', textAlign: 'right', ...(m != null && g > m ? { borderColor: 'var(--kirmizi)', color: 'var(--kirmizi)' } : {}) }} inputMode="numeric"
                value={adet[s.urun_id] ?? ''} onChange={(e) => setAdet((a) => ({ ...a, [s.urun_id]: e.target.value.replace(/\D/g, '') }))} /></td>
              <td style={{ textAlign: 'right', color: m != null && m < s.istenen ? 'var(--kirmizi)' : 'var(--soluk)' }}>{m ?? ''}</td>
            </tr>
          )
        })}</tbody>
      </table>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="alan" style={{ flex: '0 1 240px' }}>Nereden gönderilecek?
          <select className="giris-kutu" value={kaynak} onChange={(e) => setKaynak(Number(e.target.value) || '')}>
            <option value="">Seçin</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
          </select>
        </label>
        <label className="alan" style={{ flex: 1, minWidth: 200 }}>Not (plasiyer görür)<input className="giris-kutu" value={not} onChange={(e) => setNot(e.target.value)} placeholder="Örn. akşam araçla gelecek" /></label>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="dugme" style={{ color: 'var(--kirmizi)' }} onClick={reddet}>Reddet</button>
        <button className="dugme ana" disabled={bekle} onClick={karsila}>{bekle ? 'Kaydediliyor…' : 'Karşıla (transfer fişi oluştur)'}</button>
      </div>
    </div>
  )
}

function TalepOzet({ t }: { t: Talep }) {
  const [d, renk] = TALEP_DURUM[t.durum] ?? [t.durum, 'var(--koyu)']
  return (
    <div className="kart" style={{ borderLeft: `6px solid ${renk}`, gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span><b>{t.plasiyer?.ad}</b> <span className="soluk">· talep {t.id} · {tarih(t.zaman)} {saat(t.zaman)}{t.acil ? ' · ACİL' : ''}</span></span>
        <b style={{ color: renk }}>{d}{t.karsilama_zamani ? ` · ${saat(t.karsilama_zamani)}` : ''}</b>
      </div>
      <span>{t.satirlar.map((s) => `${s.urun?.ad} ${s.istenen}${s.verilen != null && s.verilen !== s.istenen ? ` (${s.verilen} gönderildi)` : ''}`).join(' · ')}</span>
      {(t.notu || t.cevap_notu) && <span className="soluk">{[t.notu && `Not: ${t.notu}`, t.cevap_notu && `Merkez: ${t.cevap_notu}`].filter(Boolean).join(' · ')}</span>}
    </div>
  )
}
