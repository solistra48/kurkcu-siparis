-- Deposu olmayan satış yapılmaz: plasiyerin deposu yoksa ve siparişte elle depo seçilmediyse sipariş kaydedilmez, teslim edilmez.
-- Stok artık hiçbir durumda kendiliğinden Ana Depo'dan düşmez.
create or replace function public.siparis_depo_sart() returns trigger language plpgsql set search_path to 'public' as $function$
declare v_ad text; v_depo int;
begin
  if new.tip = 'ariza' or new.durum = 'iptal' or new.depo_id is not null then return new; end if;
  select pl.ad, pl.depo_id into v_ad, v_depo from plasiyer pl where pl.id = new.plasiyer_id;
  if v_depo is not null then return new; end if;
  if new.plasiyer_id is not null then
    raise exception '% adlı plasiyerin deposu yok, satış yapılamaz. Başka plasiyer ya da siparişte bir depo seçin.', v_ad;
  end if;
  if new.durum = 'teslim' then raise exception 'Plasiyeri ve deposu seçilmemiş sipariş teslim edilemez. Önce plasiyer seçin.'; end if;
  return new; -- plasiyeri henüz seçilmemiş sipariş bekler, seçilince denetlenir
end $function$;
drop trigger if exists siparis_depo_sart on public.siparis;
create trigger siparis_depo_sart before insert or update of plasiyer_id, depo_id, durum on public.siparis for each row execute function public.siparis_depo_sart();

create or replace function public.siparis_deposu(p_siparis bigint) returns integer language sql stable set search_path to 'public' as $function$
  select coalesce(s.depo_id, (select pl.depo_id from plasiyer pl where pl.id = s.plasiyer_id)) from siparis s where s.id = p_siparis $function$;

-- Plasiyer ve depo birlikte değişince tek seferde yazılır; yoksa deposuz plasiyere elle depo seçmek de reddedilirdi
do $do$
declare d text := pg_get_functiondef('public.siparis_duzenle(bigint,jsonb)'::regprocedure); e text;
begin
  e := replace(d, 'depo_id = (select pl.depo_id from plasiyer pl where pl.id = (p->>''plasiyer_id'')::int) where id = p_id;',
    'depo_id = coalesce(nullif(p->>''depo_id'', '''')::int, (select pl.depo_id from plasiyer pl where pl.id = (p->>''plasiyer_id'')::int)) where id = p_id;');
  if e = d then raise exception 'siparis_duzenle: beklenen metin yok'; end if;
  execute e;
end $do$;

-- Gece çalışan para testi, deneme satışını deposu olan kayıtla yapar
do $do$
declare d text := pg_get_functiondef('public.para_testi()'::regprocedure); e text;
begin
  e := replace(d, 'from plasiyer where aktif and not hesap_verir order by id limit 1;', 'from plasiyer where aktif and not hesap_verir and depo_id is not null order by id limit 1;');
  if e = d then raise exception 'para_testi: beklenen metin yok'; end if;
  execute e;
end $do$;
