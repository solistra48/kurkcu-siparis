import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'

type Sonuc = { zaman: string; toplam: number; hatali: number; satirlar: { ad: string; beklenen: number; cikan: number | null }[] }
const zamanYaz = (z: string) => new Date(z).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const yanlis = (x: Sonuc['satirlar'][number]) => x.cikan == null || Number(x.cikan) !== Number(x.beklenen)

// Her gece para hesaplarını deneyen testin son sonucu. Ana sayfada yalnız hata varsa görünür (yönetici dışındakine kayıt gelmez).
export default function ParaTesti({ yalnizHata = false }: { yalnizHata?: boolean }) {
  const [s, setS] = useState<Sonuc | null | undefined>(undefined)
  useEffect(() => {
    void sb.from('para_test').select('zaman, toplam, hatali, satirlar').order('id', { ascending: false }).limit(1).then(({ data, error }) => { if (error) hataKaydet(error); else setS((data?.[0] as Sonuc | undefined) ?? null) })
  }, [])
  if (!s) return yalnizHata || s === undefined ? null : <p>Para hesabı kontrolü henüz çalışmadı.</p>
  const eski = Date.now() - new Date(s.zaman).getTime() > 36 * 3600e3
  if (yalnizHata && !s.hatali) return null
  return (
    <div className={`uyari ${s.hatali ? 'kirmizi' : eski ? 'turuncu' : 'yesil'}`}>
      <b>{s.hatali ? `Para hesabı kontrolü: ${s.hatali} hesap yanlış çıktı` : `✓ Para hesabı kontrolü: ${s.toplam} hesabın hepsi doğru`}</b> <small>({zamanYaz(s.zaman)})</small>
      {eski && <div>Son gece çalışmamış, Claude'a bildirin.</div>}
      {s.hatali > 0 && <><ul style={{ margin: '4px 0', paddingLeft: 18 }}>{s.satirlar.filter(yanlis).map((x) => <li key={x.ad}>{x.ad}{x.cikan != null && `: ${x.beklenen} olmalıydı, ${x.cikan} çıktı`}</li>)}</ul>Programda bir hesap bozulmuş olabilir. Claude'a "para kontrolü hata verdi" yazın.</>}
    </div>
  )
}
