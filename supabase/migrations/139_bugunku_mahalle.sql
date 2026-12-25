-- Bugünkü Siparişler: plasiyere göre mahalle adetleri için görünümün sonuna mahalle adı eklenir (diğer sütunlar aynı kalır)
do $$
declare t text := rtrim(pg_get_viewdef('public.bugunku_siparisler'::regclass, true), E'; \n');
begin
  if t like '%AS mahalle%' then return; end if;
  t := regexp_replace(t, E'\\n   FROM siparis s\\n', E',\n    (select ma.ad from public.mahalle ma where ma.id = a.mahalle_id) AS mahalle\n   FROM siparis s\n');
  if t not like '%AS mahalle%' then raise exception 'görünüm beklenen biçimde değil'; end if;
  execute 'create or replace view public.bugunku_siparisler with (security_invoker = true) as ' || t;
end $$;
