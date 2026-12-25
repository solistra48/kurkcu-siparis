import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { buyuk, hataMetni, tarih, tl } from '../lib/format'
import { tabloExcel } from '../lib/borclu'

type M = { id: number; gun: string; aciklama: string | null; tutar: number; odeme: string; siparis_id: number | null; kalem: { ad: string } | null; plasiyer: { ad: string } | null }
const ODEME: Record<string, string> = { kasadan_nakit: 'Kasadan Nakit', kart: 'Kart', plasiyer_odedi: 'Plasiyer Ödedi' }
const sag = { textAlign: 'right' as const }
const kalemAd = (m: M) => buyuk(m.kalem?.ad ?? 'Kalemsiz')
const odeyen = (m: M) => (ODEME[m.odeme] ?? m.odeme) + (m.plasiyer ? ` · ${buyuk(m.plasiyer.ad)}` : '')
const topla = (l: M[]) => l.reduce((t, m) => t + Number(m.tutar), 0)

// Seçili tarihlerin masrafları: kalem kalem toplam ve tek tek liste. Depozito iadesi raporun masraf toplamına girmez, ayrıca yazılır.
export default function MasrafDokumu({ bas, bit, plasiyer, baslik }: { bas: string; bit: string; plasiyer: number | ''; baslik: string }) {
  const [liste, setListe] = useState<M[] | null>(null)
  const [kalem, setKalem] = useState('')
  const [hata, setHata] = useState('')
  useEffect(() => {
    let iptal = false
    setListe(null); setKalem(''); setHata('')
    void (async () => {
      const hepsi: M[] = []
      for (let i = 0; ; i += 1000) {
        let s = sb.from('masraf').select('id, gun, aciklama, tutar, odeme, siparis_id, kalem:masraf_kalemi(ad), plasiyer:plasiyer_id(ad)').gte('gun', bas).lte('gun', bit)
        if (plasiyer) s = s.eq('plasiyer_id', plasiyer)
        const { data, error } = await s.order('gun', { ascending: false }).order('id', { ascending: false }).range(i, i + 999)
        if (iptal) return
        if (error) { hataKaydet(error); setHata(hataMetni(error)); return }
        hepsi.push(...((data ?? []) as unknown as M[]))
        if ((data ?? []).length < 1000) break
      }
      setListe(hepsi)
    })()
    return () => { iptal = true }
  }, [bas, bit, plasiyer])

  const masraflar = (liste ?? []).filter((m) => !m.siparis_id), iade = topla((liste ?? []).filter((m) => m.siparis_id))
  const toplam = topla(masraflar)
  const kalemler = [...new Set(masraflar.map(kalemAd))].map((ad) => { const l = masraflar.filter((m) => kalemAd(m) === ad); return { ad, adet: l.length, tutar: topla(l) } }).sort((a, b) => b.tutar - a.tutar)
  const gorunen = kalem ? masraflar.filter((m) => kalemAd(m) === kalem) : masraflar
  const excel = () => tabloExcel(`masraflar-${bas}-${bit}`, `Masraflar · ${baslik}${kalem ? ` · ${kalem}` : ''}`, ['Tarih', 'Kalem', 'Açıklama', 'Ödeyen', 'Tutar'],
    [...gorunen.map((m) => [tarih(m.gun), kalemAd(m), m.aciklama, odeyen(m), Number(m.tutar)]), ['TOPLAM', '', '', '', topla(gorunen)]])
  return (
    <div className="kart">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>Masraflar{liste && ` · ${tl(toplam)}`}</h2>
        <button className="dugme" style={{ marginLeft: 'auto' }} disabled={!gorunen.length} onClick={excel}>Masraf Excel</button>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {!liste ? !hata && <p>Yükleniyor…</p> : !masraflar.length ? <p className="soluk" style={{ margin: 0 }}>Bu aralıkta masraf yok.</p> : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 300px', overflowX: 'auto' }}>
            <table className="liste">
              <thead><tr><th>Kalem</th><th style={sag}>Adet</th><th style={sag}>Tutar</th></tr></thead>
              <tbody>
                {kalemler.map((k) => (
                  <tr key={k.ad} style={kalem === k.ad ? { background: 'var(--mavi-acik)' } : undefined}>
                    <td><button aria-pressed={kalem === k.ad} title="Yalnız bu kalemi göster" onClick={() => setKalem(kalem === k.ad ? '' : k.ad)} style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'var(--mavi-yazi)', textAlign: 'left', cursor: 'pointer' }}>{k.ad}</button></td>
                    <td style={sag}>{k.adet}</td><td style={{ ...sag, fontWeight: 600, whiteSpace: 'nowrap' }}>{tl(k.tutar)}</td>
                  </tr>
                ))}
                <tr style={{ background: '#1F3350', color: '#fff', fontWeight: 700 }}><td>TOPLAM</td><td style={sag}>{masraflar.length}</td><td style={{ ...sag, whiteSpace: 'nowrap' }}>{tl(toplam)}</td></tr>
              </tbody>
            </table>
          </div>
          <div style={{ flex: '2 1 520px', overflowX: 'auto' }}>
            {kalem && <p style={{ margin: '0 0 6px' }}><b>{kalem}</b> gösteriliyor · {tl(topla(gorunen))} <button className="dugme" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => setKalem('')}>Tümünü Göster</button></p>}
            <table className="liste">
              <thead><tr><th>Tarih</th><th>Kalem</th><th>Açıklama</th><th>Ödeyen</th><th style={sag}>Tutar</th></tr></thead>
              <tbody>{gorunen.map((m) => <tr key={m.id}><td style={{ whiteSpace: 'nowrap' }}>{tarih(m.gun)}</td><td>{kalemAd(m)}</td><td>{m.aciklama}</td><td>{odeyen(m)}</td><td style={{ ...sag, whiteSpace: 'nowrap' }}>{tl(m.tutar)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
      <small className="soluk">Kaleme basınca yalnız o kalem listelenir.{iade > 0 && ` Müşteriye verilen depozito iadesi (${tl(iade)}) bu toplama girmez.`} Resmi giderler ayrıca yukarıdaki tablodadır.</small>
    </div>
  )
}
