-- Yetki kuralı her satır için değil, sorgu başına bir kez çalışır (arama 1 sn → 0,1 sn). Kuralların anlamı değişmez.
do $$
declare r record; u text; w text; ad text;
begin
  for r in select * from pg_policies where schemaname = 'public' loop
    u := r.qual; w := r.with_check;
    foreach ad in array array['personel_mi','yonetici_mi','plasiyer_mi','benim_plasiyerim'] loop
      u := regexp_replace(u, '(?<!SELECT )\m' || ad || '\(\)', '(select public.' || ad || '())', 'g');
      w := regexp_replace(w, '(?<!SELECT )\m' || ad || '\(\)', '(select public.' || ad || '())', 'g');
    end loop;
    if u is distinct from r.qual or w is distinct from r.with_check then
      execute format('alter policy %I on public.%I', r.policyname, r.tablename) || coalesce(' using (' || u || ')', '') || coalesce(' with check (' || w || ')', '');
    end if;
  end loop;
end $$;
