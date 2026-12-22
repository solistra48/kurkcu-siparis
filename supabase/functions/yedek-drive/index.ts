// Google Drive'daki kopyalama kodu buradan yedek listesini alır, dosyayı indirir, bitince haber verir.
// GET: liste · GET ?ad=...: dosya · POST {dosya, adet}: "Drive'a kondu". Hiçbir şeyi silemez ya da değiştiremez.
import { createClient } from 'npm:@supabase/supabase-js@2'

const AD = /^kurkcu-(yedek|mava)-[\w-]+\.(json|ndjson)\.gz$/

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: dogru } = await sb.rpc('drive_anahtar_dogru', { anahtar: req.headers.get('x-drive-anahtar') ?? '' })
  if (dogru !== true) return new Response('yetkisiz', { status: 401 })
  try {
    if (req.method === 'POST') {
      const { dosya, adet } = await req.json() as { dosya: string; adet: number }
      if (!AD.test(dosya) || !Number.isInteger(adet)) return new Response('hatalı istek', { status: 400 })
      const { error } = await sb.from('yedek_drive').upsert({ id: 1, son: new Date().toISOString(), dosya, adet })
      if (error) throw error
      return Response.json({ tamam: true })
    }
    const ad = new URL(req.url).searchParams.get('ad')
    if (ad) {
      if (!AD.test(ad)) return new Response('hatalı istek', { status: 400 })
      const { data, error } = await sb.storage.from('yedek').download(ad)
      if (error) throw error
      return new Response(data, { headers: { 'Content-Type': 'application/octet-stream' } })
    }
    const { data, error } = await sb.storage.from('yedek').list('', { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } })
    if (error) throw error
    return Response.json({ dosyalar: (data ?? []).filter((d) => AD.test(d.name)).map((d) => ({ ad: d.name, boyut: Number(d.metadata?.size ?? 0) })) })
  } catch (e) {
    return Response.json({ tamam: false, hata: String(e instanceof Error ? e.message : e) }, { status: 500 })
  }
})
