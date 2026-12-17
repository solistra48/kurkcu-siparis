import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import { hesapla } from './Depo'

type Depo = { id: number; ad: string; tur: string }
type Urun = { id: number; ad: string }
type Fis = { grup: string; fis_no: number; gun: string; zaman: string; tur: string; cikis: string | null; giris: string | null; satirlar: { urun: string; durum: string; miktar: number }[]; aciklama: string | null; kaydeden: string | null; musteri: string | null }
type Alan = 'dolu' | 'bos' | 'arizali'

const ALANLAR: [Alan, string][] = [['dolu', 'Dolu'], ['bos', 'Boş'], ['arizali', 'Arızalı']]
const TUR_AD: Record<string, string> = { transfer: 'Transfer', alim: 'Alım', tedarikci_iade: 'Tedarikçiye iade', emanet_iade: 'Emanet iadesi', duzeltme: 'Düzeltme' }
const DURUM_KISA: Record<string, string> = { dolu: 'dolu', bos: 'boş', arizali: 'arızalı' }
const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)

export default function DepoFisleri({ yonetici }: { yonetici: boolean }) {
  const [depolar, setDepolar] = useState<Depo[]>([])
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [bas, setBas] = useState(gunIst(6))
  const [bit, setBit] = useState(gunIst())
  const [filtre, setFiltre] = useState<number | ''>('')
  const [fisler, setFisler] = useState<Fis[] | null>(null)
  const [hata, setHata] = useState('')
  const [yeni, setYeni] = useState(false)

  useEffect(() => {
    Promise.all([
      sb.from('depo').select('id, ad, tur').eq('aktif', true).order('id'),
      sb.from('urun').select('id, ad').eq('bos_doner', true).eq('aktif', true).order('sira'),
    ]).then(([d, u]) => { setDepolar((d.data ?? []) as Depo[]); setUrunler((u.data ?? []) as Urun[]) })
  }, [])
  const yukle = useCallback(() => {
    setFisler(null); setHata('')
    sb.rpc('depo_fisleri', { p_bas: bas, p_bit: bit, p_depo: filtre || null }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)); setFisler([]) } else setFisler((data ?? []) as Fis[])
    })
  }, [bas, bit, filtre])
  useEffect(yukle, [yukle])

  const iptal = async (f: Fis) => {
    if (!confirm(`${f.fis_no} numaralı fiş iptal edilsin mi? Depo adetleri fişten önceki hâline döner.`)) return
    const { error } = await sb.rpc('depo_fis_iptal', { p_grup: f.grup })
    if (error) { hataKaydet(error); alert(hataMetni(error)) } else yukle()
  }

  return (
    <main className="sayfa" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <h1 style={{ fontSize: 20, marginRight: 'auto' }}>Depo Fişleri</h1>
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
        <input type="date" className="giris-kutu" style={{ width: 'auto' }} value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
        <select className="giris-kutu" style={{ width: 'auto' }} value={filtre} onChange={(e) => setFiltre(Number(e.target.value) || '')} aria-label="Depo">
          <option value="">Tüm depolar</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
        </select>
        <button className="dugme ana" onClick={() => setYeni(true)}>+ Yeni transfer fişi</button>
      </div>
      {hata && <div className="uyari kirmizi">{hata}</div>}
      <div className="kart">
        {!fisler ? <p>Yükleniyor…</p> : !fisler.length ? <p className="soluk">Bu aralıkta fiş yok.</p> : (
          <table className="liste">
            <thead><tr><th>Fiş</th><th>Tarih</th><th>İşlem</th><th>Çıkış</th><th>Giriş</th><th>Ürünler</th><th>Açıklama</th><th>Giren</th>{yonetici && <th />}</tr></thead>
            <tbody>{fisler.map((f) => (
              <tr key={f.grup}>
                <td><b>{f.fis_no}</b></td>
                <td>{tarih(f.gun)}<br /><small className="soluk">{saat(f.zaman)}</small></td>
                <td>{TUR_AD[f.tur] ?? f.tur}</td>
                <td>{f.cikis ?? (f.tur === 'duzeltme' ? f.giris : '')}</td>
                <td>{f.giris ?? ''}{f.musteri ? <><br /><small className="soluk">{f.musteri}</small></> : null}</td>
                <td>{f.satirlar.map((s, i) => <div key={i}>{s.miktar > 0 && f.tur === 'duzeltme' ? '+' : ''}{s.miktar} {DURUM_KISA[s.durum] ?? s.durum} · {s.urun}</div>)}</td>
                <td>{f.aciklama}</td>
                <td>{f.kaydeden}</td>
                {yonetici && <td><button className="dugme" onClick={() => iptal(f)}>İptal</button></td>}
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      {yeni && <YeniFis depolar={depolar} urunler={urunler} kapat={() => setYeni(false)} bitti={() => { setYeni(false); yukle() }} />}
    </main>
  )
}

function YeniFis({ depolar, urunler, kapat, bitti }: { depolar: Depo[]; urunler: Urun[]; kapat: () => void; bitti: () => void }) {
  const [cikis, setCikis] = useState<number | ''>(depolar.find((d) => d.tur === 'ana')?.id ?? '')
  const [giris, setGiris] = useState<number | ''>('')
  const [gun, setGun] = useState(gunIst())
  const [aciklama, setAciklama] = useState('')
  const [adet, setAdet] = useState<Record<string, string>>({})
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  const gunler = Array.from({ length: 7 }, (_, i) => gunIst(i))
  const [mevcut, setMevcut] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!cikis) { setMevcut({}); return }
    sb.rpc('depo_durum', { p_gun: gun, p_depo: cikis }).then(({ data }) => {
      const m: Record<string, number> = {}
      for (const r of (data ?? []) as { urun_id: number; beklenen_dolu: number; beklenen_bos: number; beklenen_arizali: number }[]) {
        m[`${r.urun_id}-dolu`] = r.beklenen_dolu; m[`${r.urun_id}-bos`] = r.beklenen_bos; m[`${r.urun_id}-arizali`] = r.beklenen_arizali
      }
      setMevcut(m)
    })
  }, [cikis, gun])
  const asan = (k: string) => { const n = hesapla(adet[k] ?? ''); return n != null && n > 0 && mevcut[k] != null && n > mevcut[k] }

  const kaydet = async () => {
    setHata('')
    if (!cikis || !giris) { setHata('Çıkış ve giriş deposunu seçin.'); return }
    if (cikis === giris) { setHata('Çıkış ve giriş deposu aynı olamaz.'); return }
    const satirlar: { urun_id: number; durum: Alan; miktar: number }[] = []
    for (const u of urunler) for (const [a] of ALANLAR) {
      const m = adet[`${u.id}-${a}`]?.trim()
      if (!m) continue
      const n = hesapla(m)
      if (n == null) { setHata(`${u.ad} için adet hatalı: "${m}"`); return }
      if (n > 0) satirlar.push({ urun_id: u.id, durum: a, miktar: n })
    }
    if (!satirlar.length) { setHata('En az bir ürün adedi girin.'); return }
    const eksi = urunler.flatMap((u) => ALANLAR.filter(([a]) => asan(`${u.id}-${a}`)).map(([a, ad]) => `${u.ad} ${ad.toLocaleLowerCase('tr-TR')}: ${mevcut[`${u.id}-${a}`]} var`))
    if (eksi.length && !confirm(`Çıkış deposunda yeterli görünmüyor, fiş kaydedilirse eksiye düşer:\n\n${eksi.join('\n')}\n\nYine de kaydedilsin mi?`)) return
    setBekle(true)
    const { error } = await sb.rpc('depo_hareket_ekle', { p: { tur: 'transfer', gun, depo_id: cikis, karsi_depo_id: giris, aciklama, satirlar } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }
  const depoSec = (v: number | '', set: (x: number | '') => void, ad: string) => (
    <select className="giris-kutu" value={v} onChange={(e) => set(Number(e.target.value) || '')} aria-label={ad}>
      <option value="">{ad}</option>
      {(['ana', 'arac', 'plasiyer'] as const).map((t) => (
        <optgroup key={t} label={t === 'ana' ? 'Ana depo' : t === 'arac' ? 'Araçlar' : 'Plasiyer depoları'}>
          {depolar.filter((x) => x.tur === t).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
        </optgroup>
      ))}
    </select>
  )
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yeni transfer fişi">
        <h2 style={{ fontSize: 18 }}>Yeni transfer fişi</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 8, alignItems: 'end' }}>
          <label className="alan">Çıkış deposu{depoSec(cikis, setCikis, 'Nereden?')}</label>
          <button className="dugme" title="Yönü çevir" onClick={() => { setCikis(giris); setGiris(cikis) }}>⇄</button>
          <label className="alan">Giriş deposu{depoSec(giris, setGiris, 'Nereye?')}</label>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <label className="alan" style={{ flex: 1 }}>Tarih
            <select className="giris-kutu" value={gun} onChange={(e) => setGun(e.target.value)}>
              {gunler.map((g, i) => <option key={g} value={g}>{i === 0 ? 'Bugün' : i === 1 ? 'Dün' : tarih(g)}</option>)}
            </select>
          </label>
          <label className="alan" style={{ flex: 2 }}>Açıklama<input className="giris-kutu" value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder="Örn. akşam boş iadesi, plaka" /></label>
        </div>
        <table className="liste">
          <thead><tr><th>Ürün</th>{ALANLAR.map(([a, ad]) => <th key={a} style={{ width: 90 }}>{ad}</th>)}</tr></thead>
          <tbody>{urunler.map((u) => (
            <tr key={u.id}>
              <td>{u.ad}</td>
              {ALANLAR.map(([a]) => (
                <td key={a}><input className="giris-kutu" style={{ padding: '6px 8px', textAlign: 'right', ...(asan(`${u.id}-${a}`) ? { borderColor: 'var(--kirmizi)', color: 'var(--kirmizi)' } : {}) }} inputMode="numeric" value={adet[`${u.id}-${a}`] ?? ''}
                  onChange={(e) => setAdet((x) => ({ ...x, [`${u.id}-${a}`]: e.target.value }))} aria-label={`${u.ad} ${a}`} />
                  {mevcut[`${u.id}-${a}`] != null && <small style={{ display: 'block', textAlign: 'right', color: asan(`${u.id}-${a}`) || mevcut[`${u.id}-${a}`] < 0 ? 'var(--kirmizi)' : 'var(--soluk)' }}>var: {mevcut[`${u.id}-${a}`]}</small>}</td>
              ))}
            </tr>
          ))}</tbody>
        </table>
        <small className="soluk">Adetlere "14+6" gibi toplama yazabilirsiniz. "var" çıkış deposunda son sayım ve hareketlere göre olması gereken adettir; aşan adet kırmızı görünür.</small>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : 'Fişi kaydet'}</button>
        </div>
      </div>
    </div>
  )
}
