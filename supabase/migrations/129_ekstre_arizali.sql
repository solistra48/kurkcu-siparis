-- Müşteri ekstresi: sipariş satırlarına 'arizali' (arızalı değişim adedi) eklendi. Tutar ve bakiye hesabı değişmez, yalnız bilgi.
do $d$
declare v text := pg_get_functiondef('public.musteri_ekstre_ayrinti(bigint,integer)'::regprocedure); e text := $$'fiyat', ss.birim_fiyat)$$;
begin
  if position('''arizali''' in v) > 0 then return; end if;
  if position(e in v) = 0 then raise exception 'Beklenen satır bulunamadı'; end if;
  execute replace(v, e, $$'fiyat', ss.birim_fiyat, 'arizali', nullif(ss.arizali, 0))$$);
end $d$;
