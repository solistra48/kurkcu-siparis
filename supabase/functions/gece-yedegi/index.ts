// Günde üç kez (03:17, 13:17, 21:17) tüm tabloları sıkıştırılmış JSON olarak 'yedek' kovasına koyar. Gece yedeği 30 gün, gündüz yedekleri 7 gün kalır.
// {"mava":true}: MAVA hareketlerini yükleme başına bir dosyaya yazar (dosya varsa yeniden almaz), son 2 yükleme kalır.
import { createClient } from 'npm:@supabase/supabase-js@2'

const SAKLA_GUN = 30, SAKLA_GUNDUZ = 7

// deno-lint-ignore no-explicit-any
async function mavaYedegi(sb: any) {
  const { data: y, error } = await sb.from('mava_yukleme').select('id, satir').eq('durum', 'aktif').maybeSingle()
  if (error) throw error
  if (!y) return { tamam: true, atlandi: 'yükleme yok' }
  const ad = `kurkcu-mava-${y.id}.ndjson.gz`
  const { data: var_ } = await sb.storage.from('yedek').list('', { limit: 1000, search: 'kurkcu-mava-' })
  const eskiler = ((var_ ?? []) as { name: string }[]).map((d) => d.name)
  if (eskiler.includes(ad)) return { tamam: true, atlandi: ad }
  const sikistir = new CompressionStream('gzip'), yazici = sikistir.writable.getWriter(), cikti = new Response(sikistir.readable).arrayBuffer()
  let musteri = 0, sira = 0, adet = 0
  for (;;) {
    const { data: p, error } = await sb.rpc('yedek_mava_parca', { p_yukleme: y.id, p_musteri: musteri, p_sira: sira })
    if (error) throw new Error(`mava: ${error.message}`)
    if (!p.adet) break
    await yazici.write(new TextEncoder().encode(p.veri.replace(/\n/g, ' ') + '\n'))
    adet += p.adet; musteri = p.musteri; sira = p.sira
  }
  await yazici.close()
  if (adet !== y.satir) throw new Error(`mava: ${adet} satır okundu, ${y.satir} olmalı`)
  const gz = await cikti
  const { error: yErr } = await sb.storage.from('yedek').upload(ad, gz, { contentType: 'application/gzip', upsert: true })
  if (yErr) throw yErr
  const no = (n: string) => Number(n.match(/mava-(\d+)/)?.[1] ?? 0)
  const sil = eskiler.sort((a, b) => no(b) - no(a)).slice(1)
  if (sil.length) await sb.storage.from('yedek').remove(sil)
  return { tamam: true, dosya: ad, boyut: gz.byteLength, adet }
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const anahtar = req.headers.get('x-yedek-anahtar') ?? ''
  const { data: dogru } = await sb.rpc('yedek_anahtar_dogru', { anahtar })
  if (!dogru) return new Response('yetkisiz', { status: 401 })

  const istek = await req.json().catch(() => ({})) as { mava?: boolean }
  try {
    if (istek.mava) return Response.json(await mavaYedegi(sb))
    const { data: tablolar, error } = await sb.rpc('yedek_tablolari')
    if (error) throw error
    const { data: yapi, error: yapiErr } = await sb.rpc('yedek_yapi') // boş projeyi yeniden kuran SQL
    if (yapiErr) throw new Error(`yapı: ${yapiErr.message}`)
    const yedek: Record<string, unknown> = { alindi: new Date().toISOString(), yapi, tablolar: {} }
    const sayilar: Record<string, number> = {}
    for (const t of tablolar as string[]) {
      const { data, error } = await sb.rpc('yedek_tablo', { t })
      if (error) throw new Error(`${t}: ${error.message}`)
      ;(yedek.tablolar as Record<string, unknown>)[t] = data
      sayilar[t] = (data as unknown[]).length
    }
    const json = new TextEncoder().encode(JSON.stringify(yedek))
    const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
    const simdi = new Date(Date.now() + 3 * 3600_000).toISOString(), saat = simdi.slice(11, 13) // İstanbul saati
    const ad = `kurkcu-yedek-${simdi.slice(0, 10)}${Number(saat) >= 6 ? `-${saat}` : ''}.json.gz` // gündüz yedeğinin adında saati de var
    const { error: yErr } = await sb.storage.from('yedek').upload(ad, gz, { contentType: 'application/gzip', upsert: true })
    if (yErr) throw yErr

    const { data: dosyalar } = await sb.storage.from('yedek').list('', { limit: 1000 })
    const sinir = (gun: number) => new Date(Date.now() - gun * 86400_000).toISOString().slice(0, 10)
    const eski = (dosyalar ?? []).map((d) => d.name).filter((n) => (n.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '9999') < sinir(/\d{4}-\d{2}-\d{2}-\d{2}\./.test(n) ? SAKLA_GUNDUZ : SAKLA_GUN))
    if (eski.length) await sb.storage.from('yedek').remove(eski)

    return Response.json({ tamam: true, dosya: ad, boyut: gz.byteLength, silinen: eski.length, yapi: (yapi as string).length, sayilar })
  } catch (e) {
    await sb.from('sorun_kaydi').insert({ ekran: 'gece-yedegi', aciklama: `Gece yedeği alınamadı: ${e instanceof Error ? e.message : String(e)}` })
    return Response.json({ tamam: false, hata: String(e) }, { status: 500 })
  }
})
