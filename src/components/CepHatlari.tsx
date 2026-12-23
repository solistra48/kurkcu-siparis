import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, telefonYaz } from '../lib/format'
import { buradaAcilir, buradaAcilsin, hatArarGetir, hattanAra } from '../lib/cepHat'

type Hat = { id: number; ad: string; olusturuldu: string; son_arama: string | null; arar: boolean }
const gun = (z: string) => new Date(z).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Cebe gelen aramayı programa gönderen telefonlar
export default function CepHatlari({ arar, setArar }: { arar: boolean; setArar: (v: boolean) => void }) {
  const [liste, setListe] = useState<Hat[] | null>(null)
  const [burada, setBurada] = useState(buradaAcilir)
  const [hata, setHata] = useState('')
  const [no, setNo] = useState('')
  const [sonuc, setSonuc] = useState<[string, string] | null>(null)
  const dene = async () => { setSonuc(['', 'Telefona gönderiliyor…']); const r = await hattanAra(no.replace(/\D/g, '')); setSonuc([r.oldu ? 'yesil' : 'kirmizi', `${r.mesaj}.`]) }
  const yukle = useCallback(() => { sb.from('cep_hat').select('id, ad, olusturuldu, son_arama, arar').order('id').then(({ data, error }) => { if (error) { hataKaydet(error); setHata(hataMetni(error)) } else { setListe(data as Hat[]); void hatArarGetir().then(setArar) } }) }, [])
  useEffect(yukle, [yukle])
  const kaldir = async (h: Hat) => {
    if (!confirm(`${h.ad} kaldırılsın mı? Bu telefona gelen aramalar artık programda açılmaz.`)) return
    const { error } = await sb.from('cep_hat').delete().eq('id', h.id)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else yukle()
  }
  return (
    <div className="kart" style={{ maxWidth: 620 }}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Bağlı Cep Telefonu</h2>
      <p className="soluk" style={{ margin: 0 }}>Telefon çalınca müşteri programda açılır; programdaki telefon işaretine basınca bu telefon arar. Telefondaki Kürkçü Ticaret uygulamasında ana menüdeki "Telefon bağlantısı"ndan açılır.</p>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {liste && (liste.length ? <table className="tablo"><thead><tr><th>Telefon</th><th>Açıldı</th><th>Son gelen</th><th>Arama yapar</th><th /></tr></thead><tbody>
        {liste.map((h) => <tr key={h.id}><td>{h.ad}</td><td>{gun(h.olusturuldu)}</td><td>{h.son_arama ? gun(h.son_arama) : 'Henüz yok'}</td><td>{h.arar ? '✓' : 'İzin verilmemiş'}</td><td><button className="dugme" onClick={() => kaldir(h)}>Kaldır</button></td></tr>)}
      </tbody></table> : <div className="uyari">Henüz açılmış telefon yok.</div>)}
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={burada} onChange={(e) => { setBurada(e.target.checked); buradaAcilsin(e.target.checked) }} />Cebe gelen aramalar bu bilgisayarda açılsın</label>
      {arar && <label className="alan">Aramayı denemek için bir numara yazın
        <span style={{ display: 'flex', gap: 8 }}><input className="giris-kutu" style={{ flex: 1 }} inputMode="tel" placeholder="0532 123 45 67" value={no} onChange={(e) => setNo(telefonYaz(e.target.value))} />
          <button className="dugme koyu" disabled={!/^0\d{10}$/.test(no.replace(/\D/g, '')) || sonuc?.[0] === ''} onClick={() => void dene()}>Ara</button></span></label>}
      {sonuc && <div className={`uyari ${sonuc[0]}`} role="status">{sonuc[1]}</div>}
    </div>
  )
}
