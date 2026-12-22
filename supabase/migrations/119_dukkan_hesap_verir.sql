-- Dükkan Hesabı da hesap verir: nakdi, plasiyerlerinki gibi "Hesap al"a basılınca kasaya girer.
-- Doğrudan kasaya girmiş geçmiş günler, rakamları değişmesin diye o gün alınmış hesap olarak yazılır.
do $do$
declare v_id int; f text; a text := 'select id into d from plasiyer where aktif and not hesap_verir order by id limit 1;';
begin
  select id into strict v_id from plasiyer where ad = 'Dükkan Hesabı' for update;
  insert into hesap_teslim (plasiyer_id, gun, kasa_gun, tutar, nakit_fark, aciklama)
  select v_id, x.gun, x.gun, x.nakit - x.masraf, 0, 'Geçiş kaydı: bu günün nakdi doğrudan kasaya girmişti'
  from plasiyer_acik_gunler(v_id, bugun() - 1) x where x.nakit >= x.masraf;
  update plasiyer set hesap_verir = true where id = v_id;
  -- Otomatik para testi hesap vermeyen birini arar; artık olmadığı için test içinde geçici biri açılır (test sonunda geri alınır)
  select pg_get_functiondef('public.para_testi()'::regprocedure) into f;
  if position(a in f) = 0 then raise exception 'para_testi beklenen gibi değil'; end if;
  execute replace(f, a, a || $y$
    if d is null then insert into plasiyer (ad, hesap_verir, depo_id) select 'OTOMATİK TEST', false, depo_id from plasiyer where ad = 'Dükkan Hesabı' returning id into d; end if;$y$);
end $do$;
