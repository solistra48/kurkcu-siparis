// Her gece tüm tabloları sıkıştırılmış JSON olarak 'yedek' kovasına koyar, 30 günden eskileri siler.
import { createClient } from 'npm:@supabase/supabase-js@2'

const SAKLA_GUN = 30

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const anahtar = req.headers.get('x-yedek-anahtar') ?? ''
  const { data: dogru } = await sb.rpc('yedek_anahtar_dogru', { anahtar })
  if (!dogru) return new Response('yetkisiz', { status: 401 })

  try {
    const { data: tablolar, error } = await sb.rpc('yedek_tablolari')
    if (error) throw error
    const yedek: Record<string, unknown> = { alindi: new Date().toISOString(), tablolar: {} }
    const sayilar: Record<string, number> = {}
    for (const t of tablolar as string[]) {
      const { data, error } = await sb.rpc('yedek_tablo', { t })
      if (error) throw new Error(`${t}: ${error.message}`)
      ;(yedek.tablolar as Record<string, unknown>)[t] = data
      sayilar[t] = (data as unknown[]).length
    }
    const json = new TextEncoder().encode(JSON.stringify(yedek))
    const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
    const tarih = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10) // İstanbul günü
    const ad = `kurkcu-yedek-${tarih}.json.gz`
    const { error: yErr } = await sb.storage.from('yedek').upload(ad, gz, { contentType: 'application/gzip', upsert: true })
    if (yErr) throw yErr

    const { data: dosyalar } = await sb.storage.from('yedek').list('', { limit: 1000 })
    const sinir = new Date(Date.now() - SAKLA_GUN * 86400_000).toISOString().slice(0, 10)
    const eski = (dosyalar ?? []).map((d) => d.name).filter((n) => (n.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '9999') < sinir)
    if (eski.length) await sb.storage.from('yedek').remove(eski)

    return Response.json({ tamam: true, dosya: ad, boyut: gz.byteLength, silinen: eski.length, sayilar })
  } catch (e) {
    await sb.from('sorun_kaydi').insert({ ekran: 'gece-yedegi', aciklama: `Gece yedeği alınamadı: ${e instanceof Error ? e.message : String(e)}` })
    return Response.json({ tamam: false, hata: String(e) }, { status: 500 })
  }
})
