-- Bütün ürünlerin stoğu: tüp ve damacana gün sonu sayımıyla, diğer ürünler (su, dedantör, hortum, ızgara…) hareketlerin toplamıyla izlenir
do $do$
declare d text := pg_get_functiondef('public.siparis_teslim(bigint,text,numeric,integer,jsonb)'::regprocedure); e text;
begin
  e := replace(d, E'\n  end loop;\nend ', E'\n  end loop;\n  -- Boşu dönmeyen ürünler de depodan düşer\n  insert into stok_hareket (depo_id, urun_id, durum, miktar, tur, grup, siparis_id, musteri_id, aciklama)\n  select v_depo, ss.urun_id, ''dolu'', -round(sum(ss.adet))::int, ''teslim'', v_grup, p_siparis, s.musteri_id, ''Fiş '' || s.fis_no\n  from siparis_satir ss join urun u on u.id = ss.urun_id where ss.siparis_id = p_siparis and not u.bos_doner\n  group by ss.urun_id having round(sum(ss.adet)) <> 0;\nend ');
  if e = d then raise exception 'siparis_teslim: beklenen metin yok'; end if;
  execute e;
end $do$;

create or replace function public.diger_stok(p_gun date default null, p_depo int default null) returns table(depo_id int, urun_id int, adet int)
language sql stable set search_path to 'public' as $function$
  select h.depo_id, h.urun_id, sum(h.miktar)::int from stok_hareket h join urun u on u.id = h.urun_id
  where not u.bos_doner and h.durum = 'dolu' and h.gun <= coalesce(p_gun, bugun()) and (p_depo is null or h.depo_id = p_depo)
  group by 1, 2
$function$;

-- Sayılan adet yazılır, aradaki fark düzeltme hareketi olarak işlenir
create or replace function public.diger_stok_say(p jsonb) returns int
language plpgsql security definer set search_path to 'public' as $function$
declare v_depo int := (p->>'depo_id')::int; v_grup uuid := gen_random_uuid(); e jsonb; v_say int; v_var int; n int := 0;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and rol in ('yonetici', 'personel')) then raise exception 'Stok sayımını ofis girer'; end if;
  if not exists (select 1 from depo where id = v_depo) then raise exception 'Depo seçin'; end if;
  perform pg_advisory_xact_lock(54, v_depo);
  for e in select * from jsonb_array_elements(coalesce(p->'satirlar', '[]')) loop
    v_say := (e->>'sayilan')::int;
    if v_say is null or v_say < 0 then raise exception 'Adetleri kontrol edin'; end if;
    if not exists (select 1 from urun where id = (e->>'urun_id')::int and not bos_doner) then raise exception 'Tüp ve damacana gün sonu sayımına yazılır'; end if;
    select coalesce(sum(miktar), 0) into v_var from stok_hareket where depo_id = v_depo and urun_id = (e->>'urun_id')::int and durum = 'dolu';
    if v_say <> v_var then
      insert into stok_hareket (depo_id, urun_id, durum, miktar, tur, grup, aciklama)
      values (v_depo, (e->>'urun_id')::int, 'dolu', v_say - v_var, 'duzeltme', v_grup, 'Sayım: ' || v_var || ' → ' || v_say);
      n := n + 1;
    end if;
  end loop;
  return n;
end $function$;
revoke execute on function public.diger_stok(date, int), public.diger_stok_say(jsonb) from public, anon;
grant execute on function public.diger_stok(date, int), public.diger_stok_say(jsonb) to authenticated;

-- Anasayfa: teslim edilmemiş siparişler gününe bakılmadan görünür; bugün açılan ve bugün teslim edilenler de
do $do$
declare d text := rtrim(pg_get_viewdef('public.bugunku_siparisler'::regclass, true), ';'); i int;
begin
  i := position('  WHERE (NOT s.ileri_bekliyor' in d);
  if i = 0 then raise exception 'bugunku_siparisler: beklenen metin yok'; end if;
  execute 'create or replace view public.bugunku_siparisler with (security_invoker = true) as ' || left(d, i - 1) ||
    '  WHERE (not s.ileri_bekliyor and s.durum in (''yeni'', ''yolda''))
        or (s.durum not in (''yeni'', ''yolda'') and s.olusturuldu >= gun_basi(bugun()))
        or (s.durum = ''teslim'' and s.teslim_zamani >= gun_basi(bugun()))';
end $do$;
