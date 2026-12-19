-- 1) Personeli seçilmemiş (merkezde alınan) tahsilat ve plasiyersiz sipariş Günlük Kasa'da "MERKEZ / OFİS" satırında görünür
create or replace function public.gunluk_kasa(p_gun date, p_depo integer default null)
 returns table(plasiyer_id integer, personel text, ciro numeric, nakit numeric, banka numeric, cek numeric, indirim numeric, pos jsonb, siparisten_tahsil numeric, veresiye numeric, cariden_tahsil numeric, toplam_tahsilat numeric, balans numeric, masraf numeric, teslim_nakit numeric, fazla numeric)
 language sql stable set search_path to 'public' as $function$
  with t as (
    select tt.id, coalesce(tt.plasiyer_id, 0) plasiyer_id, tt.siparis_id, tt.tutar, tt.yontem, tt.pos_id, (tt.siparis_id is not null) siparisten
    from tahsilat tt
    where tt.durum <> 'silindi' and tt.zaman >= gun_basi(p_gun) and tt.zaman < gun_basi(p_gun + 1)
  ), s as (
    select si.id, coalesce(si.plasiyer_id, 0) plasiyer_id, (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = si.id) tutar,
      (select coalesce(sum(t.tutar), 0) from t where t.siparis_id = si.id and t.yontem <> 'indirim') alinan
    from siparis si
    where si.durum = 'teslim' and si.teslim_zamani >= gun_basi(p_gun) and si.teslim_zamani < gun_basi(p_gun + 1)
  ), p as (
    select pl.id, pl.ad from plasiyer pl
    where p_depo is null or pl.depo_id = p_depo
    union all
    select 0, 'Merkez / Ofis' where p_depo is null and (exists (select 1 from t where t.plasiyer_id = 0) or exists (select 1 from s where s.plasiyer_id = 0 and s.tutar > 0))
  ), satir as (
    select p.id plasiyer_id, p.ad personel,
      coalesce((select sum(tutar) from s where s.plasiyer_id = p.id), 0) ciro,
      coalesce((select sum(greatest(tutar - alinan, 0)) from s where s.plasiyer_id = p.id), 0) veresiye,
      coalesce((select sum(greatest(alinan - tutar, 0)) from s where s.plasiyer_id = p.id), 0) fazla,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'nakit'), 0) nakit,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'havale'), 0) banka,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'cek'), 0) cek,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'indirim'), 0) indirim,
      coalesce((select jsonb_object_agg(po.ad, coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and t.yontem = 'kart' and t.pos_id = po.id), 0)) from pos po), '{}'::jsonb) pos,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and siparisten and yontem <> 'indirim'), 0) siparisten_tahsil,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and not siparisten and yontem <> 'indirim'), 0) cariden_tahsil,
      coalesce((select sum(m.tutar) from masraf m where m.gun = p_gun and m.odeme = 'plasiyer_odedi' and m.plasiyer_id = p.id), 0) masraf
    from p
  )
  select plasiyer_id, personel, ciro, nakit, banka, cek, indirim, pos, siparisten_tahsil, veresiye, cariden_tahsil,
         siparisten_tahsil + cariden_tahsil toplam_tahsilat, siparisten_tahsil + cariden_tahsil - ciro balans,
         masraf, nakit - masraf teslim_nakit, fazla
  from satir order by plasiyer_id = 0, personel;
$function$;

-- 2) Kasa kapandıktan sonra o güne yazılan para (geç alınan hesap, unutulan masraf) ve kapatılmadan geçilen günün parası kaybolmaz, sonraki güne girer.
--    sonradan: önceki günlerden bu güne geçen net para; sonraya: bu günün kasası kapandıktan sonra yazıldığı için sonraki güne geçen net para
create function public.kasa_durumu(p_gun date)
 returns table(devir numeric, devir_gunu date, nakit_giren numeric, nakit_masraf numeric, olmasi_gereken numeric, sayilan numeric, kupurler jsonb, kapandi timestamptz, dukkan_nakit numeric, plasiyer_hesap numeric, diger_giris numeric, diger_cikis numeric, sonradan numeric, sonraya numeric)
 language sql stable set search_path to 'public' as $function$
  with onceki as (select k.gun, k.sayilan, k.kapandi from kasa_gunu k where k.gun < p_gun and k.kapandi is not null order by k.gun desc limit 1),
  bu as (select * from kasa_gunu where gun = p_gun),
  hareket as (
    select (t.zaman at time zone 'Europe/Istanbul')::date gun, t.zaman, 'dukkan' tur, t.tutar, t.tutar net
      from tahsilat t left join plasiyer p on p.id = t.plasiyer_id
      where t.durum <> 'silindi' and t.yontem = 'nakit' and not coalesce(p.hesap_verir, false) and t.zaman >= gun_basi(coalesce((select gun from onceki), p_gun)) and t.zaman < gun_basi(p_gun + 1)
    union all select h.gun, h.zaman, 'hesap', h.tutar, h.tutar from hesap_teslim h where h.gun <= p_gun
    union all select m.gun, m.zaman, 'masraf', m.tutar, -m.tutar from masraf m where m.odeme = 'kasadan_nakit' and m.gun <= p_gun
    union all select d.gun, d.zaman, d.yon, d.tutar, case when d.yon = 'giris' then d.tutar else -d.tutar end from kasa_diger d where d.gun <= p_gun
  ), h as (
    select x.*, coalesce(x.zaman > (select kapandi from bu), false) gec from hareket x
    where x.gun = p_gun or (exists (select 1 from onceki) and (x.gun > (select gun from onceki) or x.zaman > (select kapandi from onceki)))
  ), t as (
    select coalesce((select sayilan from onceki), (select devir from bu), 0) devir,
      coalesce(sum(tutar) filter (where gun = p_gun and not gec and tur = 'dukkan'), 0) dukkan, coalesce(sum(tutar) filter (where gun = p_gun and not gec and tur = 'hesap'), 0) plasiyerden,
      coalesce(sum(tutar) filter (where gun = p_gun and not gec and tur = 'masraf'), 0) masraf, coalesce(sum(tutar) filter (where gun = p_gun and not gec and tur = 'giris'), 0) dg,
      coalesce(sum(tutar) filter (where gun = p_gun and not gec and tur = 'cikis'), 0) dc, coalesce(sum(net) filter (where gun < p_gun and not gec), 0) sonradan, coalesce(sum(net) filter (where gec), 0) sonraya
    from h
  )
  select t.devir, (select gun from onceki), t.dukkan + t.plasiyerden, t.masraf, t.devir + t.dukkan + t.plasiyerden + t.dg - t.masraf - t.dc + t.sonradan,
    (select b.sayilan from bu b), (select b.kupurler from bu b), (select b.kapandi from bu b), t.dukkan, t.plasiyerden, t.dg, t.dc, t.sonradan, t.sonraya
  from t
$function$;
revoke all on function public.kasa_durumu(date) from public, anon;
grant execute on function public.kasa_durumu(date) to authenticated, service_role;
