-- Depo artık kullanıcının ayarıdır: aynı depoyu birden çok plasiyer kullanabilir. Semte kullanıcı yazılınca deposu semtin deposu olur.
alter table public.plasiyer add column if not exists depo_id int;
alter table public.semt add column if not exists depo_id int;
comment on column public.plasiyer.depo_id is 'Kullanıcının deposu (depo.id). depo.plasiyer_id artık kullanılmaz; yabancı anahtar eski açık sayfaların sorgusunu bozmasın diye konmadı';
update public.plasiyer p set depo_id = (select min(d.id) from public.depo d where d.plasiyer_id = p.id) where depo_id is null;
update public.plasiyer p set depo_id = (select id from public.depo where ad = 'MERKEZ') where p.ad = 'Dükkan Hesabı' and p.depo_id is null;
update public.semt s set depo_id = (select d.id from public.depo d where replace(d.ad, ' ', '') = case s.ad when 'KÖYLER' then 'KÖY' when 'PROPAN SERVİSİ' then 'PROPAN' else replace(s.ad, ' ', '') end) where depo_id is null;

-- PostgREST: plasiyer sorgusunda depo:kendi_depo(id, ad)
create or replace function public.kendi_depo(p public.plasiyer) returns setof public.depo language sql stable set search_path to 'public' as $$ select * from depo where id = p.depo_id $$;
revoke execute on function public.kendi_depo(public.plasiyer) from public, anon;
grant execute on function public.kendi_depo(public.plasiyer) to authenticated;

create or replace function public.semt_kullanici_ver(p_semt int, p_plasiyer int) returns text
language plpgsql security definer set search_path to 'public' as $function$
declare v_depo int; v_ad text; v_eski int;
begin
  if not yonetici_mi() then raise exception 'Bu ayarı yönetici değiştirir'; end if;
  update semt set plasiyer_id = p_plasiyer where id = p_semt returning depo_id into v_depo;
  if not found then raise exception 'Semt bulunamadı'; end if;
  select ad, depo_id into v_ad, v_eski from plasiyer where id = p_plasiyer;
  -- Dükkan Hesabı hep kendi deposunda kalır: mağaza satışı oradan düşer
  if p_plasiyer is null or v_depo is null or v_ad = 'Dükkan Hesabı' or v_eski is not distinct from v_depo then return null; end if;
  update plasiyer set depo_id = v_depo where id = p_plasiyer;
  return v_ad || ' kullanıcısının deposu ' || (select ad from depo where id = v_depo) || ' oldu.';
end $function$;
revoke execute on function public.semt_kullanici_ver(int, int) from public, anon;
grant execute on function public.semt_kullanici_ver(int, int) to authenticated;

do $do$
declare d text; e text; f text; v text;
begin
  foreach f in array array['siparis_kaydet(jsonb)', 'siparis_duzenle(bigint,jsonb)', 'ariza_kaydet(jsonb)', 'siparis_deposu(bigint)'] loop
    d := pg_get_functiondef(('public.' || f)::regprocedure);
    e := regexp_replace(d, 'select d\.id from depo d where d\.plasiyer_id = (.+?)( order by d\.id)? limit 1\)', 'select pl.depo_id from plasiyer pl where pl.id = \1)', 'g');
    if e = d then raise exception '%: beklenen metin yok', f; end if;
    execute e;
  end loop;
  d := pg_get_functiondef('public.talep_olustur(jsonb)'::regprocedure);
  e := replace(d, 'select id into v_depo from depo where plasiyer_id = v_pl and aktif order by id limit 1;', 'select depo_id into v_depo from plasiyer where id = v_pl;');
  if e = d then raise exception 'talep_olustur: beklenen metin yok'; end if; execute e;
  d := pg_get_functiondef('public.gunluk_kasa(date,integer)'::regprocedure);
  e := replace(d, 'exists (select 1 from depo d where d.id = p_depo and d.plasiyer_id = pl.id)', 'pl.depo_id = p_depo');
  if e = d then raise exception 'gunluk_kasa: beklenen metin yok'; end if; execute e;
  foreach v in array array['plasiyer_siparisleri', 'bugunku_siparisler'] loop
    d := pg_get_viewdef(('public.' || v)::regclass, true);
    e := regexp_replace(d, 'SELECT min\(d\.id\) AS min\s+FROM depo d\s+WHERE d\.plasiyer_id = s\.plasiyer_id', 'SELECT pl.depo_id FROM plasiyer pl WHERE pl.id = s.plasiyer_id');
    if e = d then raise exception '%: beklenen metin yok', v; end if;
    execute 'create or replace view public.' || v || ' with (security_invoker = true) as ' || e;
  end loop;
end $do$;
