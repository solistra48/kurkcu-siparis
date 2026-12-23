-- Sipariş Al'daki haritada merkezin "doğru" dediği yer adrese yazılır, plasiyerin Yol tarifi oraya gider.
-- Haritadan enlem/boylam okunamadığı için teyit edilen arama yazısı saklanır; koordinat yapıştırılırsa enlem/boylam yazılır.
alter table public.adres add column if not exists konum_arama text;

create or replace function public.adres_konum_teyit(p_adres bigint, p_arama text default null, p_enlem double precision default null, p_boylam double precision default null)
 returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if not personel_mi() or plasiyer_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if (p_enlem is null) <> (p_boylam is null) then raise exception 'Konum eksik'; end if;
  if p_enlem is not null and not (p_enlem between 35 and 43 and p_boylam between 25 and 45) then raise exception 'Konum Türkiye dışında görünüyor'; end if;
  -- Üçü de boşsa teyit kaldırılır
  update adres set enlem = p_enlem, boylam = p_boylam, konum_arama = case when p_enlem is null then left(nullif(trim(p_arama), ''), 300) end,
    konum_kaynak = case when p_enlem is not null or nullif(trim(p_arama), '') is not null then 'merkez' end,
    konum_tarihi = case when p_enlem is not null or nullif(trim(p_arama), '') is not null then now() end where id = p_adres;
  if not found then raise exception 'Adres bulunamadı'; end if;
end $f$;
revoke all on function public.adres_konum_teyit(bigint, text, double precision, double precision) from public, anon;
grant execute on function public.adres_konum_teyit(bigint, text, double precision, double precision) to authenticated;

-- Plasiyer kapıda konum kaydederse merkezin arama yazısının yerine geçer
create or replace function public.adres_konum_kaydet(p_adres bigint, p_enlem double precision, p_boylam double precision)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is not null and not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if plasiyer_mi() and not exists (select 1 from siparis where adres_id = p_adres and plasiyer_id = benim_plasiyerim()) then raise exception 'Bu adres sizin siparişinizde değil'; end if;
  update adres set enlem = p_enlem, boylam = p_boylam, konum_arama = null, konum_kaynak = 'plasiyer', konum_tarihi = now() where id = p_adres;
end $function$;

-- Adres yazısı değişince eski adresin teyidi kalmaz
create or replace function public.adres_konum_eskidi() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if new.metin is distinct from old.metin and new.konum_arama is not distinct from old.konum_arama then
    new.konum_arama := null; if new.enlem is null then new.konum_kaynak := null; new.konum_tarihi := null; end if;
  end if;
  return new;
end $f$;
create or replace trigger adres_konum_eskidi before update of metin on public.adres for each row when (old.konum_arama is not null) execute function public.adres_konum_eskidi();

do $d$
declare v text := pg_get_viewdef('public.plasiyer_siparisleri'::regclass, true); y text;
begin
  if position('konum_arama' in v) = 0 then
    y := regexp_replace(v, 's\.avans\s+FROM siparis s', E's.avans,\n    a.konum_arama\n   FROM siparis s');
    if y = v then raise exception 'plasiyer_siparisleri beklenen gibi değil'; end if;
    execute 'create or replace view public.plasiyer_siparisleri with (security_invoker = true) as ' || y;
  end if;
end $d$;
notify pgrst, 'reload schema';
