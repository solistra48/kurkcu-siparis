-- Plasiyerin hesabı alınırken POS fişleri de yazılır. kart: {"pos_id": fiş tutarı}; kart_fark = fiş − sistem (yalnız yazılan POS'lar).
-- Fiş sistemden azsa o tutar nakit alınmıştır: teslim edilecek nakit o kadar artar, böylece sonraki hesaba yanlış fark devretmez.
alter table public.hesap_teslim add column if not exists kart jsonb, add column if not exists kart_fark numeric(12,2) not null default 0;
do $do$
declare d text := pg_get_functiondef('public.plasiyer_hesap_durumu(date)'::regprocedure); e text;
begin
  e := replace(d, 'from plasiyer_nakit_gunleri(p.id, p_gun) x), 0)', 'from plasiyer_nakit_gunleri(p.id, p_gun) x), 0) - coalesce((select sum(h.kart_fark) from hesap_teslim h where h.plasiyer_id = p.id and h.gun <= p_gun), 0)');
  if e = d then raise exception 'plasiyer_hesap_durumu: beklenen metin yok'; end if;
  execute e;
end $do$;
