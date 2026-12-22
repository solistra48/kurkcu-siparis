import { sb } from './supabase'
import { gunAvansi, avansTopla } from './avans'

// Akşam hesabına yalnız hesabı alınan plasiyerler girer; hesap vermeyenler (Merkez / Ofis) her gün girer.
// Birikmiş günler birlikte alındıysa hepsi paranın alındığı akşama sayılır.
type Kisi = { plasiyer_id: number; personel: string; nakit: number; banka: number; masraf: number; teslim_nakit: number; pos: Record<string, number> }
type Masraf = { odeme: string; plasiyer_id: number | null }
export type Aksam<S extends Kisi, M extends Masraf> = { personel: S[]; masraflar: M[]; avans: number; haric: { ad: string; nakit: number }[] }
const SECIM = 'id, zaman, aciklama, tutar, odeme, plasiyer_id, kalem:masraf_kalemi(ad), plasiyer:plasiyer_id(ad)'
const kart = (s: Kisi) => Number(s.banka) + Object.values(s.pos ?? {}).reduce((a, b) => a + Number(b), 0)

export async function aksamHesabi<S extends Kisi, M extends Masraf>(gun: string, bugunku: S[], masraflar: M[]): Promise<Aksam<S, M>> {
  const [t, p] = await Promise.all([sb.from('hesap_teslim').select('plasiyer_id, gun').eq('kasa_gun', gun), sb.from('plasiyer').select('id').eq('hesap_verir', true)])
  if (t.error ?? p.error) throw t.error ?? p.error
  const alinan = new Set((t.data ?? []).map((x) => `${x.plasiyer_id}|${x.gun}`)), verir = new Set((p.data ?? []).map((x) => x.id as number))
  const gunler = [...new Set([gun, ...(t.data ?? []).map((x) => x.gun as string)])]
  const parca = await Promise.all(gunler.map(async (g) => {
    const [k, m, a] = await Promise.all([
      g === gun ? { data: bugunku, error: null } : sb.rpc('gunluk_kasa', { p_gun: g }),
      g === gun ? { data: masraflar, error: null } : sb.from('masraf').select(SECIM).eq('gun', g).eq('odeme', 'plasiyer_odedi'), gunAvansi(g),
    ])
    if (k.error ?? m.error) throw k.error ?? m.error
    const girer = (id: number | null) => (id != null && verir.has(id) ? alinan.has(`${id}|${g}`) : g === gun)
    return {
      kisi: ((k.data ?? []) as S[]).filter((x) => girer(x.plasiyer_id)), avans: a.filter((x) => girer(x.plasiyer_id)),
      masraf: ((m.data ?? []) as unknown as M[]).filter((x) => (x.odeme === 'plasiyer_odedi' ? girer(x.plasiyer_id) : g === gun)),
    }
  }))
  const kisiler = new Map<number, S>()
  for (const x of parca.flatMap((y) => y.kisi)) {
    const e = kisiler.get(x.plasiyer_id), pos = { ...(e?.pos ?? {}) }
    for (const [ad, v] of Object.entries(x.pos ?? {})) pos[ad] = (pos[ad] ?? 0) + Number(v)
    kisiler.set(x.plasiyer_id, { ...(e ?? x), nakit: Number(e?.nakit ?? 0) + Number(x.nakit), banka: Number(e?.banka ?? 0) + Number(x.banka), pos })
  }
  return {
    personel: [...kisiler.values()], masraflar: parca.flatMap((y) => y.masraf), avans: avansTopla(parca.flatMap((y) => y.avans)),
    haric: bugunku.filter((x) => verir.has(x.plasiyer_id) && !alinan.has(`${x.plasiyer_id}|${gun}`) && (Number(x.nakit) || Number(x.masraf) || kart(x))).map((x) => ({ ad: x.personel, nakit: Number(x.teslim_nakit) })),
  }
}
