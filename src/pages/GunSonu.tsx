import { avansTopla, gunAvansi } from '../lib/avans'
import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { tl, hataMetni } from '../lib/format'
import Masraflarim from '../components/Masraflarim'

type KasaSatir = { plasiyer_id: number; ciro: number; nakit: number; banka: number; cek: number; indirim: number; pos: Record<string, number>; siparisten_tahsil: number; veresiye: number; fazla?: number; cariden_tahsil: number; masraf: number }

const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)

export default function GunSonu({ plasiyerId, yonetici }: { plasiyerId: number | null; yonetici: boolean }) {
  const [secili, setSecili] = useState<number | null>(() => plasiyerId ?? (Number(localStorage.getItem('plasiyer_ekrani')) || null))
  const [plasiyerler, setPlasiyerler] = useState<{ id: number; ad: string }[]>([])
  const [gun, setGun] = useState(gunIst())
  const [poslar, setPoslar] = useState<{ id: number; ad: string }[]>([])
  const [kasa, setKasa] = useState<KasaSatir | null>(null)
  const [perf, setPerf] = useState<{ teslim_sayisi: number; ort_dk: number | null; en_uzun_dk: number | null; gec_45: number } | null>(null)
  const [avans, setAvans] = useState(0)
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)

  useEffect(() => { if (secili) localStorage.setItem('plasiyer_ekrani', String(secili)) }, [secili])
  useEffect(() => {
    sb.from('pos').select('id, ad').eq('aktif', true).order('id').then(({ data }) => setPoslar(data ?? []))
    if (yonetici) sb.from('plasiyer').select('id, ad').eq('aktif', true).neq('tur', 'tahsilatci').order('ad').then(({ data }) => setPlasiyerler(data ?? []))
  }, [yonetici])

  const yukle = useCallback(async () => {
    if (!secili) return
    void gunAvansi(gun, secili).then((l) => setAvans(avansTopla(l)))
    const [k, pf] = await Promise.all([
      sb.rpc('gunluk_kasa', { p_gun: gun }),
      sb.rpc('plasiyer_performans', { p_bas: gun, p_bit: gun }),
    ])
    setPerf(((pf.data ?? []) as { plasiyer_id: number; teslim_sayisi: number; ort_dk: number | null; en_uzun_dk: number | null; gec_45: number }[]).find((x) => x.plasiyer_id === secili) ?? null)
    const e = k.error
    if (e) { hataKaydet(e); setMesaj(['kirmizi', hataMetni(e)]); return }
    setKasa(((k.data ?? []) as KasaSatir[]).find((x) => x.plasiyer_id === secili) ?? null)
  }, [secili, gun])
  useEffect(() => { yukle() }, [yukle])

  const posSistem = (p: { id: number; ad: string }) => Number(kasa?.pos?.[p.ad] ?? 0)
  const kartSistem = poslar.reduce((t, p) => t + posSistem(p), 0)

  const satir = (ad: string, deger: number, vurgu?: string) => <div className="gs-satir"><span>{ad}</span><b style={vurgu ? { color: vurgu } : undefined}>{tl(deger)}</b></div>
  const gunler = Array.from({ length: 7 }, (_, i) => gunIst(i))

  return (
    <main className="plasiyer-ekran">
      <div style={{ display: 'flex', gap: 6 }}>
        {yonetici && (
          <select className="giris-kutu" value={secili ?? ''} onChange={(e) => setSecili(Number(e.target.value) || null)} aria-label="Plasiyer">
            <option value="">Plasiyer seçin</option>{plasiyerler.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
          </select>
        )}
        <select className="giris-kutu" value={gun} onChange={(e) => setGun(e.target.value)} aria-label="Gün">
          {gunler.map((g, i) => <option key={g} value={g}>{i === 0 ? 'Bugün' : i === 1 ? 'Dün' : new Date(g).toLocaleDateString('tr-TR')}</option>)}
        </select>
      </div>
      {!secili ? <p className="soluk">{yonetici ? 'Plasiyer seçin.' : 'Hesabınıza plasiyer atanmamış. Yöneticiye haber verin.'}</p> : (
        <>
          <div className="kart">
            <div className="pl-ust"><b>Gün sonu kasa raporu</b></div>
            <div className="pl-ozet" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
              <div><span>Teslim edilen</span><b>{perf?.teslim_sayisi ?? 0}</b></div>
              <div><span>Ortalama süre</span><b>{perf?.ort_dk != null ? `${perf.ort_dk} dk` : '—'}</b></div>
              <div><span>45 dk üstü</span><b style={{ color: perf?.gec_45 ? 'var(--kirmizi)' : undefined }}>{perf?.gec_45 ?? 0}</b></div>
            </div>
            {satir('Ciro (teslim edilen)', Number(kasa?.ciro ?? 0))}
            {satir('Nakit tahsilat', Number(kasa?.nakit ?? 0))}
            {satir('Kart (POS toplamı)', kartSistem)}
            {avans > 0 && satir('· bunun avansı', avans)}
            {Number(kasa?.banka) > 0 && satir('Banka / havale', Number(kasa?.banka))}
            {Number(kasa?.cek) > 0 && satir('Çek / senet', Number(kasa?.cek))}
            {Number(kasa?.indirim) > 0 && satir('İndirim', Number(kasa?.indirim))}
            {satir('Veresiye (cari) verilen', Number(kasa?.veresiye ?? 0), '#1E3A8A')}
            {Number(kasa?.fazla) > 0 && satir('Siparişten fazla alınan', Number(kasa?.fazla))}
            {Number(kasa?.cariden_tahsil) > 0 && satir('Cariden tahsilat', Number(kasa?.cariden_tahsil))}
            {satir('Cebimden masraf', -Number(kasa?.masraf ?? 0), '#991B1B')}
          </div>

          <Masraflarim key={`${secili}-${gun}`} plasiyer={secili} gun={gun} silebilir={yonetici} degisti={yukle} />

          {mesaj && <div className={`uyari ${mesaj[0]}`}>{mesaj[1]}</div>}
        </>
      )}
    </main>
  )
}
