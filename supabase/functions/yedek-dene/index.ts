// Yedek dosyasını gerçek tablolara dokunmadan yedek_deneme şemasına açar: {"dosya":"kurkcu-yedek-2026-12-19.json.gz"}
import { createClient } from 'npm:@supabase/supabase-js@2'

const PARCA = 5000

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: dogru } = await sb.rpc('yedek_anahtar_dogru', { anahtar: req.headers.get('x-yedek-anahtar') ?? '' })
  if (!dogru) return new Response('yetkisiz', { status: 401 })
  try {
    const { dosya } = await req.json() as { dosya: string }
    const { data, error } = await sb.storage.from('yedek').download(dosya)
    if (error) throw error
    const metin = await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text()
    const sayilar: Record<string, number> = {}
    const yukle = async (t: string, l: unknown[]) => {
      sayilar[t] ??= 0
      for (let i = 0; i === 0 || i < l.length; i += PARCA) {
        const { data: n, error } = await sb.rpc('yedek_dene_yukle', { t, veri: l.slice(i, i + PARCA) })
        if (error) throw new Error(`${t}: ${error.message}`)
        sayilar[t] += n as number
      }
    }
    if (dosya.includes('mava')) for (const s of metin.split('\n')) { if (s) await yukle('aktarim_mava_hareket', JSON.parse(s)) }
    else for (const [t, l] of Object.entries((JSON.parse(metin) as { tablolar: Record<string, unknown[]> }).tablolar)) await yukle(t, l)
    return Response.json({ tamam: true, dosya, sayilar })
  } catch (e) {
    return Response.json({ tamam: false, hata: String(e instanceof Error ? e.message : e) }, { status: 500 })
  }
})
