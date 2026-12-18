-- Siparişte depo elle seçilebilir (örn. plasiyer Alper, ürün MERKEZ'den); seçilmezse plasiyerin kendi deposu
do $do$
declare d text; e text; v text;
begin
  d := pg_get_functiondef('public.siparis_kaydet(jsonb)'::regprocedure);
  e := replace(d, '(select d.id from depo d where d.plasiyer_id = nullif(p->>''plasiyer_id'','''')::int order by d.id limit 1),',
    'coalesce(nullif(p->>''depo_id'','''')::int, (select d.id from depo d where d.plasiyer_id = nullif(p->>''plasiyer_id'','''')::int order by d.id limit 1)),');
  if e = d then raise exception 'siparis_kaydet: beklenen metin yok'; end if;
  execute e;
  d := pg_get_functiondef('public.siparis_duzenle(bigint,jsonb)'::regprocedure);
  e := replace(d, '  -- Telefondaki liste siparişteki', E'  if nullif(p->>''depo_id'', '''') is not null then\n    if s.durum in (''teslim'', ''iptal'') then raise exception ''Teslim ya da iptal edilmiş siparişte depo değişmez''; end if;\n    update siparis set depo_id = (p->>''depo_id'')::int where id = p_id;\n  end if;\n  -- Telefondaki liste siparişteki');
  if e = d then raise exception 'siparis_duzenle: beklenen metin yok'; end if;
  execute e;
  foreach v in array array['plasiyer_siparisleri', 'bugunku_siparisler'] loop
    d := pg_get_viewdef(('public.' || v)::regclass, true);
    e := replace(d, E'\n   FROM siparis s\n', E',\n    s.depo_id,\n    ( SELECT d.ad FROM depo d WHERE d.id = s.depo_id) AS depo_ad,\n    s.depo_id IS NOT NULL AND s.depo_id IS DISTINCT FROM ( SELECT min(d.id) FROM depo d WHERE d.plasiyer_id = s.plasiyer_id) AS baska_depo\n   FROM siparis s\n');
    if e = d then raise exception '%: beklenen metin yok', v; end if;
    execute 'create or replace view public.' || v || ' with (security_invoker = true) as ' || e;
  end loop;
end $do$;
