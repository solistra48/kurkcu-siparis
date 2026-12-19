import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { aramaMetni, saat, hataMetni, tarih } from '../lib/format'
import SayimOzeti from './SayimOzeti'
import DigerStok from './DigerStok'
import DepoIzleme from '../components/DepoIzleme'
import DepoRapor from '../components/DepoRapor'
import { hesapla } from '../lib/hesapla'

type Depo = { id: number; ad: string; tur: string; plasiyer_id: number | null }
type Urun = { id: number; ad: string; sira: number }
type Durum = {
  depo_id: number; urun_id: number; devir_gun: string | null
  devir_dolu: number; devir_bos: number; devir_arizali: number
  teslim_dolu: number; teslim_bos: number; teslim_arizali: number
  diger_dolu: number; diger_bos: number; diger_arizali: number
  beklenen_dolu: number; beklenen_bos: number; beklenen_arizali: number
  sayilan_dolu: number | null; sayilan_bos: number | null; sayilan_arizali: number | null
}
type Hareket = { id: number; grup: string; zaman: string; tur: string; durum: string; miktar: number; urun: string; karsi_depo: string | null; fis_no: number | null; musteri: string | null; aciklama: string | null }
type Alan = 'dolu' | 'bos' | 'arizali'

const ALANLAR: [Alan, string][] = [['dolu', 'Dolu'], ['bos', 'Boş'], ['arizali', 'Arızalı']]
const TUR_AD: Record<string, string> = { teslim: 'Teslim', transfer: 'Transfer', alim: 'Alım (Milangaz)', tedarikci_iade: 'Tedarikçiye iade', emanet_iade: 'Emanet iadesi', duzeltme: 'Düzeltme' }
const DURUM_AD: Record<string, string> = { dolu: 'Dolu', bos: 'Boş', arizali: 'Arızalı' }

const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)
const GUN_ADI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']

export default function DepoSayfa({ ilk }: { ilk?: string } = {}) {
  const [gun, setGun] = useState(gunIst())
  const [depolar, setDepolar] = useState<Depo[]>([])
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [depo, setDepo] = useState<number | ''>('')
  const [sekme, setSekme] = useState<'sayim' | 'izle' | 'ozet' | 'diger'>(ilk === 'diger' ? 'diger' : 'sayim')
  const [ofis, setOfis] = useState(false) // yönetici ve dükkan bütün depoları, plasiyer yalnız kendi deposunu görür

  useEffect(() => {
    (async () => {
      const [d, u, me, k] = await Promise.all([
        sb.from('depo').select('id, ad, tur').order('id'),
        sb.from('urun').select('id, ad, sira').eq('bos_doner', true).eq('aktif', true).order('sira'),
        sb.auth.getUser(),
        sb.from('plasiyer').select('id, depo_id').eq('aktif', true),
      ])
      const kullanan = (k.data ?? []) as { id: number; depo_id: number | null }[]
      const dl = (d.data ?? []).map((x) => ({ ...x, plasiyer_id: kullanan.find((y) => y.depo_id === x.id)?.id ?? null })) as Depo[]
      setDepolar(dl); setUrunler((u.data ?? []) as Urun[])
      const uid = me.data.user?.id
      const p = uid ? (await sb.from('personel').select('rol, plasiyer_id').eq('user_id', uid).maybeSingle()).data : null
      const of = !!p && p.rol !== 'plasiyer'
      setOfis(of)
      const kendi = dl.find((x) => p?.plasiyer_id && x.id === kullanan.find((y) => y.id === p.plasiyer_id)?.depo_id)
      setDepo(kendi?.id ?? '')
      if (!of) setDepolar(kendi ? [kendi] : [])
      if (of) setSekme((s) => (s === 'diger' ? s : 'izle'))
    })()
  }, [])

  const gunler = Array.from({ length: 7 }, (_, i) => gunIst(i))
  const depoAc = (id: number) => { setDepo(id); setSekme('sayim'); scrollTo(0, 0) }

  const gunSec = (
    <div className="dy-gunler" role="group" aria-label="Gün">
      {gunler.map((g, i) => <button key={g} type="button" className={g === gun ? 'acik' : undefined} aria-pressed={g === gun} onClick={() => setGun(g)}>{i === 0 ? 'Bugün' : i === 1 ? 'Dün' : GUN_ADI[new Date(g).getDay()]}<small>{tarih(g)}</small></button>)}
    </div>
  )
  const secili = depolar.find((x) => x.id === depo)
  return (
    <main className="sayfa" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
      <div className="ds dy">
        <div className="ds-ust"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="Kürkçü Ticaret" /><div><h2>{ofis ? 'DEPO YÖNETİM' : 'DEPO'}</h2><p>{ofis ? 'Depo sayımı girişi ve izleme' : 'Gün sonu depo sayımı'}</p></div></div>
        {ofis && <>
          <div className="dy-sekme">
            <button type="button" className={sekme === 'sayim' ? 'acik' : undefined} onClick={() => setSekme('sayim')}>Depo Girişi</button>
            <button type="button" className={sekme === 'izle' ? 'acik' : undefined} onClick={() => setSekme('izle')}>Depo İzleme</button>
          </div>
          <div className="dy-ek">
            <button type="button" className={`sessiz${sekme === 'ozet' ? ' acik' : ''}`} onClick={() => setSekme('ozet')}>Sayım özeti</button>
            <button type="button" className={`sessiz${sekme === 'diger' ? ' acik' : ''}`} onClick={() => setSekme('diger')}>Diğer ürünler</button>
          </div>
        </>}
        {sekme !== 'diger' && gunSec}
        {ofis && sekme === 'sayim' && (
          <select className="dy-depo" value={depo} onChange={(e) => setDepo(Number(e.target.value) || '')} aria-label="Depo">
            <option value="">Depo seçin</option>
            {(['ana', 'plasiyer', 'arac'] as const).map((t) => (
              <optgroup key={t} label={t === 'plasiyer' ? 'Plasiyer depoları' : t === 'ana' ? 'Ana depo' : 'Araçlar'}>
                {depolar.filter((x) => x.tur === t).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
              </optgroup>
            ))}
          </select>
        )}
      </div>
      {ofis && sekme === 'diger' ? <DigerStok depo={depo} depolar={depolar} sec={setDepo} />
        : ofis && sekme === 'ozet' ? <SayimOzeti gun={gun} depolar={depolar} urunler={urunler} />
        : ofis && sekme === 'izle' ? <DepoIzleme gun={gun} depolar={depolar} ac={depoAc} />
        : secili ? <Sayim key={`${depo}-${gun}`} gun={gun} depo={secili} depolar={depolar} urunler={urunler} yonetici={ofis} />
        : <p className="soluk">{ofis ? 'Sayım girmek için depo seçin.' : 'Hesabınıza depo seçilmemiş. Depoyu yönetici Kullanıcılar sayfasından seçer.'}</p>}
    </main>
  )
}

function Sayim({ gun, depo, depolar, urunler, yonetici }: { gun: string; depo: Depo; depolar: Depo[]; urunler: Urun[]; yonetici: boolean }) {
  const [durum, setDurum] = useState<Durum[]>([])
  const [hareketler, setHareketler] = useState<Hareket[]>([])
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [hareketAcik, setHareketAcik] = useState(false)
  const [kisiler, setKisiler] = useState('')

  const yukle = useCallback(async () => {
    const [d, h] = await Promise.all([
      sb.rpc('depo_durum', { p_gun: gun, p_depo: depo.id }),
      sb.from('stok_hareket_detay').select('id, grup, zaman, tur, durum, miktar, urun, karsi_depo, fis_no, musteri, aciklama').eq('gun', gun).eq('depo_id', depo.id).order('zaman'),
    ])
    const e = d.error ?? h.error
    if (e) { hataKaydet(e); setMesaj(['kirmizi', hataMetni(e)]); return }
    setDurum((d.data ?? []) as Durum[]); setHareketler((h.data ?? []) as Hareket[])
  }, [gun, depo.id])
  useEffect(() => { void yukle() }, [yukle])
  useEffect(() => { sb.from('plasiyer').select('ad').eq('aktif', true).eq('depo_id', depo.id).order('ad').then(({ data }) => setKisiler((data ?? []).map((x) => x.ad).join(', '))) }, [depo.id])

  const hareketSil = async (grup: string) => {
    if (!confirm('Bu hareket silinsin mi? Transferse karşı depodaki kaydı da silinir.')) return
    const { error } = await sb.from('stok_hareket').delete().eq('grup', grup).neq('tur', 'teslim')
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]) } else yukle()
  }

  return (
    <>
      <DepoRapor depo={depo} kisi={kisiler} plasiyer={depo.plasiyer_id} gun={gun} beklenen={yonetici ? durum.filter((x) => x.devir_gun) : undefined} gonderildi={() => void yukle()} />
      {mesaj && <div className={`uyari ${mesaj[0]}`}>{mesaj[1]}</div>}
      {yonetici && durum.length > 0 && (
        <div className="kart">
          <b>Hesap dökümü</b>
          <div style={{ overflowX: 'auto' }}>
            <table className="sayim-tablo dokum">
              <thead><tr><th>Ürün</th><th></th><th>Devir</th><th>Teslim</th><th>Diğer</th><th>Beklenen</th><th>Sayılan</th></tr></thead>
              <tbody>{durum.map((r) => ALANLAR.map(([a, ad], i) => (
                <tr key={`${r.urun_id}-${a}`} className={i === 0 ? 'ilk' : ''}>
                  <td>{i === 0 ? urunler.find((u) => u.id === r.urun_id)?.ad : ''}</td><td className="soluk">{ad}</td>
                  <td>{r[`devir_${a}`]}</td><td>{r[`teslim_${a}`] || ''}</td><td>{r[`diger_${a}`] || ''}</td><td><b>{r[`beklenen_${a}`]}</b></td><td>{r[`sayilan_${a}`] ?? '—'}</td>
                </tr>
              )))}</tbody>
            </table>
          </div>
        </div>
      )}

      <div className="kart">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b>Günün hareketleri</b>
          <button className="dugme koyu" onClick={() => setHareketAcik(true)}>Hareket ekle</button>
        </div>
        {hareketler.length === 0 ? <span className="soluk">Bu gün için hareket yok.</span> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="sayim-tablo dokum">
              <thead><tr><th>Saat</th><th>İşlem</th><th>Ürün</th><th>Durum</th><th>Adet</th><th>Açıklama</th><th></th></tr></thead>
              <tbody>{hareketler.map((h) => (
                <tr key={h.id}>
                  <td>{saat(h.zaman)}</td>
                  <td>{TUR_AD[h.tur] ?? h.tur}{h.karsi_depo ? ` · ${h.miktar < 0 ? '→' : '←'} ${h.karsi_depo}` : ''}</td>
                  <td>{h.urun}</td><td>{DURUM_AD[h.durum]}</td>
                  <td><b style={{ color: h.miktar < 0 ? 'var(--kirmizi)' : 'var(--yesil)' }}>{h.miktar > 0 ? '+' : ''}{h.miktar}</b></td>
                  <td className="soluk">{[h.musteri, h.aciklama].filter(Boolean).join(' · ')}</td>
                  <td>{yonetici && h.tur !== 'teslim' && <button className="dugme" style={{ padding: '2px 8px', fontSize: 12, color: 'var(--kirmizi)' }} onClick={() => hareketSil(h.grup)}>Sil</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      {hareketAcik && <HareketPencere gun={gun} depo={depo} depolar={depolar} urunler={urunler} kapat={() => setHareketAcik(false)} bitti={() => { setHareketAcik(false); yukle() }} />}
    </>
  )
}


type HSatir = { urun_id: number | ''; durum: Alan; miktar: string }
function HareketPencere({ gun, depo, depolar, urunler, kapat, bitti }: { gun: string; depo: Depo; depolar: Depo[]; urunler: Urun[]; kapat: () => void; bitti: () => void }) {
  const [tur, setTur] = useState('transfer')
  const [yon, setYon] = useState<'gelen' | 'giden'>('gelen')
  const [karsi, setKarsi] = useState<number | ''>(depo.tur === 'ana' ? '' : depolar.find((d) => d.tur === 'ana')?.id ?? '')
  const [satirlar, setSatirlar] = useState<HSatir[]>([{ urun_id: '', durum: 'dolu', miktar: '' }])
  const [aciklama, setAciklama] = useState('')
  const [musteriAra, setMusteriAra] = useState('')
  const [musteriler, setMusteriler] = useState<{ id: number; ad: string; soyad: string | null; telefon: string | null }[]>([])
  const [musteri, setMusteri] = useState<{ id: number; ad: string } | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)

  useEffect(() => {
    if (tur !== 'emanet_iade' || musteriAra.trim().length < 3) { setMusteriler([]); return }
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(musteriAra) }).then(({ data }) => setMusteriler((data ?? []).slice(0, 8))), 300)
    return () => clearTimeout(t)
  }, [musteriAra, tur])

  const kaydet = async () => {
    setHata('')
    const temiz = satirlar.filter((s) => s.urun_id && s.miktar.trim())
    if (!temiz.length) { setHata('En az bir ürün ve adet girin.'); return }
    const sat = temiz.map((s) => {
      const neg = tur === 'duzeltme' && s.miktar.trim().startsWith('-')
      const m = hesapla(s.miktar.replace(/^-/, ''))
      return { urun_id: s.urun_id, durum: s.durum, miktar: m == null ? null : neg ? -m : m }
    })
    if (sat.some((s) => s.miktar == null)) { setHata('Adetleri kontrol edin.'); return }
    // Transferde "gelen": karşı depodan bu depoya; "giden": bu depodan karşı depoya
    const [kaynak, hedef] = tur === 'transfer' && yon === 'gelen' ? [karsi, depo.id] : [depo.id, karsi]
    setBekle(true)
    const { error } = await sb.rpc('depo_hareket_ekle', { p: { tur, gun, depo_id: kaynak, karsi_depo_id: tur === 'transfer' ? hedef : null, musteri_id: musteri?.id ?? null, aciklama, satirlar: sat } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }

  const satirYaz = (i: number, a: Partial<HSatir>) => setSatirlar((l) => l.map((s, j) => (j === i ? { ...s, ...a } : s)))
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Hareket ekle">
        <h2 style={{ fontSize: 18 }}>Hareket ekle · {depo.ad}</h2>
        <label className="alan">İşlem
          <select className="giris-kutu" value={tur} onChange={(e) => setTur(e.target.value)}>
            <option value="transfer">Transfer (yükleme / boş iade / araçlar arası)</option>
            <option value="alim">Alım: Milangaz'dan gelen</option>
            <option value="tedarikci_iade">Tedarikçiye gönderilen (boş, arızalı)</option>
            <option value="emanet_iade">Emanet iadesi: müşteri tüpü geri verdi</option>
            <option value="duzeltme">Düzeltme (+/−)</option>
          </select>
        </label>
        {tur === 'transfer' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="secim" style={{ flex: 1, minWidth: 200 }}>
              <button className={yon === 'gelen' ? 'acik' : ''} onClick={() => setYon('gelen')}>Bu depoya gelen</button>
              <button className={yon === 'giden' ? 'acik' : ''} onClick={() => setYon('giden')}>Bu depodan giden</button>
            </div>
            <select className="giris-kutu" style={{ flex: 1, minWidth: 160 }} value={karsi} onChange={(e) => setKarsi(Number(e.target.value) || '')} aria-label="Karşı depo">
              <option value="">{yon === 'gelen' ? 'Nereden?' : 'Nereye?'}</option>
              {depolar.filter((d) => d.id !== depo.id).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
            </select>
          </div>
        )}
        {tur === 'emanet_iade' && (
          <label className="alan">Müşteri
            {musteri ? <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{musteri.ad}</b><button className="dugme" onClick={() => setMusteri(null)}>Değiştir</button></div> : (
              <>
                <input className="giris-kutu" value={musteriAra} onChange={(e) => setMusteriAra(e.target.value)} placeholder="Ad veya telefon" />
                {musteriler.map((m) => <button key={m.id} className="sonuc" onClick={() => setMusteri({ id: m.id, ad: `${m.ad} ${m.soyad ?? ''}`.trim() })}><span>{m.ad} {m.soyad}</span><span className="soluk">{m.telefon}</span></button>)}
              </>
            )}
          </label>
        )}
        {satirlar.map((s, i) => (
          <div key={i} style={{ display: 'flex', gap: 6 }}>
            <select className="giris-kutu" style={{ flex: 3 }} value={s.urun_id} onChange={(e) => satirYaz(i, { urun_id: Number(e.target.value) || '' })} aria-label="Ürün">
              <option value="">Ürün</option>{urunler.map((u) => <option key={u.id} value={u.id}>{u.ad}</option>)}
            </select>
            {tur !== 'emanet_iade' && (
              <select className="giris-kutu" style={{ flex: 1.3 }} value={s.durum} onChange={(e) => satirYaz(i, { durum: e.target.value as Alan })} aria-label="Durum">
                {ALANLAR.map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}
              </select>
            )}
            <input className="giris-kutu" style={{ flex: 1 }} inputMode="text" placeholder={tur === 'duzeltme' ? '+/− adet' : 'Adet'} value={s.miktar} onChange={(e) => satirYaz(i, { miktar: e.target.value })} aria-label="Adet" />
          </div>
        ))}
        <button className="dugme" style={{ alignSelf: 'flex-start' }} onClick={() => setSatirlar((l) => [...l, { urun_id: '', durum: l[l.length - 1]?.durum ?? 'dolu', miktar: '' }])}>+ Satır</button>
        <label className="alan">Açıklama<input className="giris-kutu" value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder="Örn. depo fişi no, plaka" /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle || (tur === 'transfer' && !karsi) || (tur === 'emanet_iade' && !musteri)} onClick={kaydet}>Kaydet</button>
        </div>
      </div>
    </div>
  )
}
