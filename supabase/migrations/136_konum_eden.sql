-- Konumu en son kimin teyit ettiği: adı ve tarihi hem Sipariş Al'da hem telefonda görünür
alter table public.adres add column if not exists konum_eden text;

create or replace function public.adres_konum_eden() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.konum_tarihi is null then new.konum_eden := null;
  else new.konum_eden := (select p.ad from personel p where p.user_id = auth.uid()); end if;
  return new;
end $f$;
revoke all on function public.adres_konum_eden() from public, anon, authenticated;
-- Adı "z" ile başlar: adres yazısı değişince teyidi silen adres_konum_eskidi önce çalışsın
create or replace trigger adres_z_konum_eden before update on public.adres for each row when (new.konum_tarihi is distinct from old.konum_tarihi) execute function public.adres_konum_eden();

do $d$
declare v text := pg_get_viewdef('public.plasiyer_siparisleri'::regclass, true); y text;
begin
  if position('konum_eden' in v) = 0 then
    y := regexp_replace(v, 'a\.konum_arama\s+FROM siparis s', E'a.konum_arama,\n    a.konum_kaynak,\n    a.konum_tarihi,\n    a.konum_eden\n   FROM siparis s');
    if y = v then raise exception 'plasiyer_siparisleri beklenen gibi değil'; end if;
    execute 'create or replace view public.plasiyer_siparisleri with (security_invoker = true) as ' || y;
  end if;
end $d$;
notify pgrst, 'reload schema';
