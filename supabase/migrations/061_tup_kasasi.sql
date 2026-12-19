-- Günlük Tüp Hesabı: önceki sayımı olmayan depoların o günkü hareketleri de listelenir (yalnız satış adetleri için; olması gereken boş döner)
do $do$
declare d text := pg_get_functiondef('public.depo_kontrol(date,integer)'::regprocedure); e text; f text;
begin
  e := replace(d, 'where s.gun <= p_gun and (p_depo is null or s.depo_id = p_depo) group by 1, 2', 'where s.gun <= p_gun and (p_depo is null or s.depo_id = p_depo) union select h.depo_id, h.urun_id from stok_hareket h where h.gun = p_gun and (p_depo is null or h.depo_id = p_depo)');
  f := replace(e, 'h.gun > dv.g', 'h.gun > coalesce(dv.g, p_gun - 1)');
  if e = d or f = e then raise exception 'depo_kontrol: beklenen metin yok'; end if;
  execute f;
end $do$;
