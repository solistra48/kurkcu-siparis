-- Plasiyer hesabı günlüktür: her günün parası o gün alınır, eksik ya da fazla başka güne geçmez. acik_gun: parası olup hesabı alınmamış günler
create or replace function public.plasiyer_hesap_durumu(p_gun date)
 returns table(plasiyer_id integer, plasiyer text, son_hesap timestamptz, son_tutar numeric, acik_gun integer, ilk_acik_gun date, teslim_etmeli numeric)
 language sql stable set search_path to 'public' as $function$
  select p.id, p.ad, sh.zaman, sh.tutar, coalesce(a.n, 0)::int, a.ilk,
    coalesce(g.nakit - g.masraf - g.teslim, 0) - coalesce((select sum(h.kart_fark) from hesap_teslim h where h.plasiyer_id = p.id and h.gun = p_gun), 0)
  from plasiyer p
  left join lateral (select h.zaman, h.tutar from hesap_teslim h where h.plasiyer_id = p.id and h.gun <= p_gun order by h.gun desc, h.zaman desc limit 1) sh on true
  left join lateral (select count(*) n, min(x.gun) ilk from plasiyer_nakit_gunleri(p.id, p_gun) x where (x.nakit > 0 or x.masraf > 0) and not exists (select 1 from hesap_teslim h where h.plasiyer_id = p.id and h.gun = x.gun)) a on true
  left join lateral (select * from plasiyer_nakit_gunleri(p.id, p_gun) x where x.gun = p_gun) g on true
  where p.aktif and p.hesap_verir
  order by p.ad
$function$;
-- İnternetsiz girilip geç gelen kayıt kendi gününe yazılır; yalnız o günün hesabı alındıysa (dükkanda o günün kasası kapandıysa) bugüne yazılır
do $$ declare d text := pg_get_functiondef('public.gonderim_yaz(uuid,text,jsonb,text,boolean,numeric)'::regprocedure); y text; begin
  y := replace(d, 'h.plasiyer_id = v_pl and h.gun >= v_gun) or exists (select 1 from kasa_gunu k where k.gun >= v_gun and k.kapandi is not null)', 'h.plasiyer_id = v_pl and h.gun = v_gun) or (exists (select 1 from kasa_gunu k where k.gun = v_gun and k.kapandi is not null) and not exists (select 1 from plasiyer x where x.id = v_pl and x.hesap_verir))');
  if y = d then raise exception 'beklenen metin yok'; end if;
  y := replace(y, 'h.plasiyer_id = v_pl and h.gun >= v_gun', 'h.plasiyer_id = v_pl and h.gun = v_gun');
  execute y;
end $$;
