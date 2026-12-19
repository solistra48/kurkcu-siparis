-- 1) MAVA hareketleri de yedeklenir: yükleme değişmedikçe aynı kaldığı için yükleme başına bir dosya (kurkcu-mava-<yukleme>.ndjson.gz)
create or replace function public.yedek_mava_parca(p_yukleme int, p_musteri bigint, p_sira int, p_adet int default 20000)
returns json language sql stable security definer set search_path to '' as $$
  with x as (select h.* from public.aktarim_mava_hareket h where h.yukleme = p_yukleme and (h.musteri_id, h.sira) > (p_musteri, p_sira) order by h.musteri_id, h.sira limit p_adet),
       s as (select musteri_id, sira from x order by musteri_id desc, sira desc limit 1)
  select json_build_object('adet', (select count(*) from x), 'musteri', (select musteri_id from s), 'sira', (select sira from s), 'veri', (select json_agg(x)::text from x))
$$;
create or replace function public.gece_yedegi_baslat() returns bigint language sql security definer set search_path to '' as $$
  select max(net.http_post(
    url := 'https://cmxqrhcakbifevavgtff.supabase.co/functions/v1/gece-yedegi',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-yedek-anahtar', (select decrypted_secret from vault.decrypted_secrets where name = 'yedek_anahtar')),
    body := b, timeout_milliseconds := 120000))
  from (values ('{}'::jsonb), ('{"mava":true}'::jsonb)) v(b)
$$;

-- 2) Geri yükleme denemesi: yedek dosyası gerçek tablolara değil, API'ye kapalı yedek_deneme şemasına açılır
create or replace function public.yedek_dene_yukle(t text, veri json) returns int language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  if not exists (select 1 from pg_catalog.pg_tables where schemaname = 'public' and tablename = t) then raise exception 'tablo yok: %', t; end if;
  create schema if not exists yedek_deneme;
  execute format('create table if not exists yedek_deneme.%I (like public.%I including all)', t, t);
  execute format('insert into yedek_deneme.%I overriding system value select * from json_populate_recordset(null::yedek_deneme.%I, $1)', t, t) using veri;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.yedek_mava_parca(int, bigint, int, int), public.yedek_dene_yukle(text, json), public.gece_yedegi_baslat() from public, anon, authenticated;
grant execute on function public.yedek_mava_parca(int, bigint, int, int), public.yedek_dene_yukle(text, json), public.gece_yedegi_baslat() to service_role;

-- 3) Güvenlik taraması: giriş yapmadan çağrılması gerekmeyen işlevler kapatılır
revoke execute on function public.cihaz_kaydet(text, int, int), public.yonetici_mi() from public, anon;
grant execute on function public.cihaz_kaydet(text, int, int), public.yonetici_mi() to authenticated, service_role;
revoke execute on function public.siparis_bildirim_tetik(), public.urun_fiyat_izle() from public, anon, authenticated; -- yalnız tetikleyici

do $$
declare m bigint := 0; s int := 0; n int := 0; j json; y int; v int;
begin
  select id into y from public.mava_yukleme where durum = 'aktif';
  if y is not null then
    loop
      j := public.yedek_mava_parca(y, m, s); exit when (j->>'adet')::int = 0;
      n := n + (j->>'adet')::int; m := (j->>'musteri')::bigint; s := (j->>'sira')::int;
    end loop;
    select count(*) into v from public.aktarim_mava_hareket where yukleme = y;
    if n <> v then raise exception 'parça sayısı tutmuyor: % / %', n, v; end if;
  end if;
  if has_function_privilege('anon', 'public.yonetici_mi()', 'execute') or has_function_privilege('anon', 'public.cihaz_kaydet(text,int,int)', 'execute')
    or has_function_privilege('authenticated', 'public.yedek_dene_yukle(text,json)', 'execute') or not has_function_privilege('authenticated', 'public.yonetici_mi()', 'execute') then raise exception 'yetkiler beklenen gibi değil'; end if;
end $$;
