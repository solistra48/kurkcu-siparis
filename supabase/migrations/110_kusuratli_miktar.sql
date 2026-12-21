-- Hortum metreyle satılır (2,5 gibi). Stok hareketi küsurat tutar; tüp, su ve diğer ürünler tam sayı kalır.
create or replace function public.kusuratli_mi(p_ad text) returns boolean language sql immutable set search_path to 'public' as $$ select ad_duz(p_ad) ~ 'HORTUM' $$;

do $goc$
declare v record; f text; d text; y text; acl_f text;
begin
  -- Sütuna bağlı görünümler tanımlarıyla saklanıp aynen geri kurulur
  create temp table _g on commit drop as select c.relname::text ad, pg_get_viewdef(c.oid) d, coalesce((select bool_or(a.grantee = 'anon'::regrole) from aclexplode(c.relacl) a), false) anon
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('takas_hesabi', 'musteri_emanet', 'stok_hareket_detay');
  if (select count(*) from _g) <> 3 then raise exception 'görünümler beklenenden farklı'; end if;
  drop view public.takas_hesabi, public.musteri_emanet, public.stok_hareket_detay;
  alter table public.stok_hareket alter column miktar type numeric;
  alter table public.stok_hareket add constraint stok_hareket_miktar_kurus check (miktar = round(miktar, 2));
  for v in select * from _g loop
    execute format('create view public.%I with (security_invoker = on) as %s', v.ad, v.d);
    execute format('revoke all on public.%I from anon', v.ad);
    execute format('grant all on public.%I to authenticated, service_role', v.ad);
    if v.anon then execute format('grant all on public.%I to anon', v.ad); end if;
  end loop;

  -- Raporlar: adet sütunları küsurat döndürür
  foreach f in array array['diger_stok', 'depo_stok_raporu', 'depo_kontrol'] loop
    select pg_get_functiondef(oid), oid::regprocedure::text into d, acl_f from pg_proc where pronamespace = 'public'::regnamespace and proname = f;
    y := regexp_replace(d, '\m(adet|devir|giren|transfer_giren|transfer_cikan|zayi|satilan|kalan|onceki_dolu|onceki_bos|giren_dolu|cikan_dolu|giren_bos|cikan_bos|satis|bos_alinan|depozitli|emanet|emanet_iade|arizali|olmali_dolu|olmali_bos|beyan_dolu|beyan_bos) integer', '\1 numeric', 'g');
    y := regexp_replace(y, '::int\M', '', 'g');
    if y = d then raise exception '% değişmedi', f; end if;
    execute 'drop function ' || acl_f;
    execute y;
    execute 'revoke all on function ' || acl_f || ' from public, anon';
    execute 'grant execute on function ' || acl_f || ' to authenticated, service_role';
  end loop;

  -- Yazan işlevler: yuvarlama kalkar
  select pg_get_functiondef('public.siparis_teslim(bigint,text,numeric,integer,jsonb)'::regprocedure) into d;
  y := replace(replace(d, '''dolu'', -round(sum(ss.adet))::int,', '''dolu'', -sum(ss.adet),'), 'having round(sum(ss.adet)) <> 0', 'having sum(ss.adet) <> 0');
  if length(d) - length(y) <> length('round()::int') + length('round()') then raise exception 'siparis_teslim beklenenden farklı'; end if;
  execute y;

  select pg_get_functiondef('public.alis_faturasi_kaydet(jsonb)'::regprocedure) into d;
  y := replace(d, '''dolu'', round(v_adet)::int, ''alim''', '''dolu'', case when kusuratli_mi(u.ad) then round(v_adet, 2) else round(v_adet) end, ''alim''');
  if y = d then raise exception 'alis_faturasi_kaydet beklenenden farklı'; end if;
  execute y;

  select pg_get_functiondef('public.diger_stok_say(jsonb)'::regprocedure) into d;
  y := replace(replace(replace(replace(d, 'v_say int; v_var int;', 'v_say numeric; v_var numeric;'), '(e->>''sayilan'')::int', '(e->>''sayilan'')::numeric'),
    'if v_say is null or v_say < 0 then', 'if v_say is null or v_say < 0 or v_say <> round(v_say, 2) or (v_say <> trunc(v_say) and not exists (select 1 from urun where id = (e->>''urun_id'')::int and kusuratli_mi(ad))) then'),
    '''Sayım: '' || v_var || '' → '' || v_say', '''Sayım: '' || trim_scale(v_var) || '' → '' || trim_scale(v_say)');
  if y not like '%v_say numeric%' or y not like '%kusuratli_mi%' or y not like '%trim_scale(v_say)%' or y like '%sayilan'')::int%' then raise exception 'diger_stok_say beklenenden farklı'; end if;
  execute y;

  select pg_get_functiondef('public.depo_acilis_kaydet(jsonb)'::regprocedure) into d;
  y := replace(d, 'and h.gun <= v_onceki), 0)::int var', 'and h.gun <= v_onceki), 0) var');
  if y = d then raise exception 'depo_acilis_kaydet beklenenden farklı'; end if;
  execute y;
end $goc$;

create or replace function public.siparis_satir_isaret() returns trigger language plpgsql set search_path to 'public' as $function$
declare v_ad text;
begin
  select ad into v_ad from urun where id = new.urun_id;
  if iade_mi(v_ad) then new.birim_fiyat := -abs(new.birim_fiyat);
  elsif new.birim_fiyat < 0 then raise exception 'Fiyat eksi olamaz'; end if;
  if new.adet <> trunc(new.adet) and not kusuratli_mi(v_ad) then raise exception '% küsuratlı satılmaz', v_ad; end if;
  return new;
end $function$;
