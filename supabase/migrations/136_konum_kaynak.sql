-- Telefonda "plasiyer teyitli" yazabilmek için konumu kimin kaydettiği de görünür
do $d$
declare v text := pg_get_viewdef('public.plasiyer_siparisleri'::regclass, true); y text;
begin
  if position('konum_kaynak' in v) = 0 then
    y := regexp_replace(v, 'a\.konum_arama\s+FROM siparis s', E'a.konum_arama,\n    a.konum_kaynak\n   FROM siparis s');
    if y = v then raise exception 'plasiyer_siparisleri beklenen gibi değil'; end if;
    execute 'create or replace view public.plasiyer_siparisleri with (security_invoker = true) as ' || y;
  end if;
end $d$;
notify pgrst, 'reload schema';
