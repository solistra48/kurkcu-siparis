-- Plasiyer deposundaki arızalı tüpleri Merkez deposuna çeker (depo fişi olarak). Arızalı dolu sayıldığı için plasiyerin dolusu düşer, Merkez'inki artar.
-- O günün sayımı daha önce girildiyse sayım da aynı adet kadar güncellenir; yoksa ertesi günün devri yanlış olurdu.
create or replace function public.arizali_merkeze_cek(p_depo int, p_adet int) returns int
language plpgsql security definer set search_path to 'public' as $function$
declare v_gun date := bugun(); v_merkez int := 1; v_grup uuid := gen_random_uuid(); r record; n int := 0; v_ac text := 'Arızalı merkeze çekildi';
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and rol in ('yonetici', 'personel')) then raise exception 'Bu işlemi merkez yapar'; end if;
  if p_depo = v_merkez or not exists (select 1 from depo where id = p_depo and aktif and not ana_depo and not sayim_disi) then raise exception 'Arızalı yalnız plasiyer deposundan çekilir'; end if;
  perform pg_advisory_xact_lock(54, least(p_depo, v_merkez)); perform pg_advisory_xact_lock(54, greatest(p_depo, v_merkez));
  for r in select d.urun_id, coalesce(d.sayilan_arizali, d.beklenen_arizali) adet from depo_durum(v_gun, p_depo) d where coalesce(d.sayilan_arizali, d.beklenen_arizali) > 0 loop
    insert into stok_hareket (gun, depo_id, urun_id, durum, miktar, tur, grup, karsi_depo_id, aciklama) values
      (v_gun, p_depo, r.urun_id, 'arizali', -r.adet, 'transfer', v_grup, v_merkez, v_ac), (v_gun, v_merkez, r.urun_id, 'arizali', r.adet, 'transfer', v_grup, p_depo, v_ac);
    update depo_sayim set dolu = greatest(dolu - r.adet, 0), arizali = greatest(arizali - r.adet, 0) where gun = v_gun and depo_id = p_depo and urun_id = r.urun_id;
    update depo_sayim set dolu = dolu + r.adet, arizali = arizali + r.adet where gun = v_gun and depo_id = v_merkez and urun_id = r.urun_id;
    n := n + r.adet;
  end loop;
  if n = 0 then raise exception 'Bu depoda arızalı tüp kalmamış'; end if;
  if n <> p_adet then raise exception 'Arızalı adedi değişmiş, sayfayı yenileyip tekrar deneyin'; end if;
  return n;
end $function$;
revoke all on function public.arizali_merkeze_cek(int, int) from public, anon;
grant execute on function public.arizali_merkeze_cek(int, int) to authenticated;

-- Fiş iptal edilirse, fişten önce girilmiş sayım da eski haline döner
do $d$
declare v text := pg_get_functiondef('public.depo_fis_iptal(uuid)'::regprocedure); e text := '  delete from stok_hareket where grup = p_grup;';
begin
  if position('Arızalı merkeze' in v) > 0 then return; end if;
  if position(e in v) = 0 then raise exception 'Beklenen satır bulunamadı'; end if;
  execute replace(v, e, $$  update depo_sayim s set dolu = greatest(s.dolu - h.miktar::int, 0), arizali = greatest(s.arizali - h.miktar::int, 0) from stok_hareket h
    where h.grup = p_grup and h.aciklama = 'Arızalı merkeze çekildi' and s.gun = h.gun and s.depo_id = h.depo_id and s.urun_id = h.urun_id
      and not exists (select 1 from depo_sayim_gonderim g where g.gun = h.gun and g.depo_id = h.depo_id and g.zaman > h.zaman);
$$ || e);
end $d$;
