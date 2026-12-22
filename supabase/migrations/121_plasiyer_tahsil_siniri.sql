-- Plasiyer müşteriden en fazla borcu + teslim ettiği siparişin tutarı kadar para alabilir; müşteri plasiyer yüzünden alacaklı duruma düşmez.
-- Sınır yalnız plasiyer girişinde (rol = plasiyer). Yönetici, dükkân ve bilgisayardaki kasa sınırsız. Avans girişi sınır dışında.
-- İnternetsiz telefonda bekleyip sonradan gelen kayıt (para zaten alınmış) reddedilmez.
-- Teslimde siparişten fazla alınan para Günlük Kasa'da "cariden tahsil" sayılır (müşterinin eski borcunu kapatan para).

-- Borç: açılış + teslim edilmiş siparişler (+ teslim edilmekte olan sipariş) − tahsilatlar. Bekleyen başka siparişler sayılmaz.
create or replace function public.tahsil_siniri_ham(p_musteri bigint, p_siparis bigint default null) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select tutar from acilis_bakiye where musteri_id = p_musteri), 0)
    + coalesce((select sum(ss.adet * ss.birim_fiyat) from siparis s join siparis_satir ss on ss.siparis_id = s.id
                where s.musteri_id = p_musteri and s.durum <> 'iptal' and (s.durum = 'teslim' or s.id = p_siparis)), 0)
    - coalesce((select sum(tutar) from tahsilat where musteri_id = p_musteri and durum <> 'silindi'), 0)
$$;
revoke execute on function public.tahsil_siniri_ham(bigint, bigint) from public, anon, authenticated;

-- Telefona: plasiyerin alabileceği en fazla tutar (eksi olabilir: müşteri zaten alacaklı). Plasiyer değilse ya da bakiye gizliyse boş.
create or replace function public.tahsil_siniri(p_musteri bigint, p_siparis bigint default null) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select case when plasiyer_mi() and not bakiye_gizli(p_musteri) then tahsil_siniri_ham(p_musteri, p_siparis) end
$$;
revoke execute on function public.tahsil_siniri(bigint, bigint) from public, anon;
grant execute on function public.tahsil_siniri(bigint, bigint) to authenticated;

create or replace function public.tahsil_siniri_denetle(p_musteri bigint, p_siparis bigint, p_alinan numeric) returns void
language plpgsql stable security definer set search_path to 'public' as $$
declare v numeric;
begin
  if not plasiyer_mi() or coalesce(current_setting('app.bekledi', true), '') = '1' then return; end if;
  v := greatest(tahsil_siniri_ham(p_musteri, p_siparis), 0);
  if p_alinan <= v + 0.004 then return; end if;
  if bakiye_gizli(p_musteri) then
    raise exception 'Bu müşteriden borcundan% fazla para alınamaz, müşteri alacaklı duruma düşer.', case when p_siparis is null then '' else ' ve sipariş tutarından' end;
  elsif v = 0 then
    raise exception 'Bu müşterinin borcu yok, % para alınamaz. Müşteri alacaklı duruma düşemez.', case when p_siparis is null then 'tahsilat için' else 'siparişten fazla' end;
  else
    raise exception 'Müşterinin % ₺. En fazla bu kadar alınabilir, müşteri alacaklı duruma düşemez.', case when p_siparis is null then 'borcu' else 'borcu ve bu sipariş toplamı' end || ' ' || replace(to_char(trunc(v), 'FM999,999,990'), ',', '.') || case when v <> trunc(v) then ',' || to_char(round((v - trunc(v)) * 100), 'FM00') else '' end;
  end if;
end $$;
revoke execute on function public.tahsil_siniri_denetle(bigint, bigint, numeric) from public, anon, authenticated;

-- Parçalı teslim: plasiyerde sınır denetlenir; müşterinin alacağı varsa cari verilmeyende de alacağı kadar eksik alınabilir
create or replace function public.siparis_teslim_parcali(p_siparis bigint, p_odemeler jsonb, p_satirlar jsonb default null::jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare e jsonb; v_ana jsonb; v_fis bigint; v_musteri bigint; v_plasiyer int; v_ilk bigint; v_alinan numeric; v_tutar numeric; v_cari boolean; v_gerekli numeric;
begin
  perform yetki_siparis(p_siparis);
  if jsonb_array_length(coalesce(p_odemeler, '[]')) = 0 then raise exception 'En az bir ödeme girin'; end if;
  for e in select * from jsonb_array_elements(p_odemeler) loop
    if e->>'yontem' is null or e->>'yontem' not in ('nakit', 'kart', 'havale', 'indirim') then raise exception 'Geçersiz ödeme şekli'; end if;
    if coalesce((e->>'tutar')::numeric, 0) <= 0 then raise exception 'Her ödemeye sıfırdan büyük bir tutar yazın'; end if;
    if e->>'yontem' in ('kart', 'havale') and nullif(e->>'pos_id', '') is null then raise exception 'Kart ve banka ödemesinde hangi banka olduğunu seçin'; end if;
  end loop;
  if not exists (select 1 from jsonb_array_elements(p_odemeler) x where x->>'yontem' <> 'indirim') then raise exception 'Yalnız indirimle teslim kapatılamaz'; end if;
  select sum((x->>'tutar')::numeric) into v_alinan from jsonb_array_elements(p_odemeler) x;
  select m.cari_verilir, si.musteri_id, (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = si.id) into v_cari, v_musteri, v_tutar
  from siparis si join musteri m on m.id = si.musteri_id where si.id = p_siparis;
  -- Plasiyer en fazla borç + sipariş kadar alır
  perform tahsil_siniri_denetle(v_musteri, p_siparis, v_alinan);
  v_gerekli := case when plasiyer_mi() then least(v_tutar, greatest(tahsil_siniri_ham(v_musteri, p_siparis), 0)) else v_tutar end;
  -- Cari verilmeyen müşteride eksik ödemeyle teslim kesinlikle kapanmaz
  if not v_cari and v_alinan < v_gerekli then raise exception 'Bu müşteriye cari verilmez: % ₺ eksik, tamamı alınmadan teslim edilemez', trim(to_char(v_gerekli - v_alinan, 'FM999999990.99'), '.'); end if;
  perform set_config('app.parcali', '1', true); -- toplam burada denetlendi, siparis_teslim tek parçaya bakmasın
  -- Siparişin ödeme şekli en büyük ödemeninkidir; teslim, stok ve o ödeme siparis_teslim ile yazılır
  select x into v_ana from jsonb_array_elements(p_odemeler) with ordinality t(x, n) order by x->>'yontem' = 'indirim', (x->>'tutar')::numeric desc, n limit 1;
  perform siparis_teslim(p_siparis, v_ana->>'yontem', (v_ana->>'tutar')::numeric, nullif(v_ana->>'pos_id', '')::int, p_satirlar);
  perform set_config('app.parcali', '', true);
  select fis_no, musteri_id, plasiyer_id into v_fis, v_musteri, v_plasiyer from siparis where id = p_siparis;
  select max(id) into v_ilk from tahsilat where siparis_id = p_siparis;
  update tahsilat set aciklama = concat_ws(' · ', aciklama, nullif(v_ana->>'aciklama', '')), vade = nullif(v_ana->>'vade', '')::date where id = v_ilk;
  insert into tahsilat (musteri_id, siparis_id, tutar, yontem, pos_id, plasiyer_id, aciklama, vade)
  select v_musteri, p_siparis, (x->>'tutar')::numeric, x->>'yontem', case when x->>'yontem' in ('kart', 'havale') then (x->>'pos_id')::int end, v_plasiyer, concat_ws(' · ', case when x->>'yontem' = 'indirim' then 'İndirim · fiş ' else 'Teslimde tahsil · fiş ' end || v_fis, nullif(x->>'aciklama', '')), nullif(x->>'vade', '')::date
  from jsonb_array_elements(p_odemeler) with ordinality t(x, n)
  where n <> (select n from jsonb_array_elements(p_odemeler) with ordinality t(x, n) order by x->>'yontem' = 'indirim', (x->>'tutar')::numeric desc, n limit 1) order by n;
end $function$;

-- Telefondan gelen kayıt: bekleyip sonradan gelen (internetsiz) kayıtta sınır denetlenmez; cariden tahsilatta (avans hariç) denetlenir
create or replace function public.gonderim_yaz(p_no uuid, p_tur text, p jsonb, p_ozet text default null::text, p_bekledi boolean default false, p_gecikme numeric default 0)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_pl int; v_an timestamptz := now(); v_gun date; v_sip bigint := nullif(p->>'siparis_id', '')::bigint; v_tutar numeric := (p->>'tutar')::numeric; v_hata text; v_kod text;
begin
  if not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  v_pl := case when plasiyer_mi() then benim_plasiyerim() else coalesce(nullif(p->>'plasiyer_id', '')::int, (select plasiyer_id from siparis where id = v_sip)) end;
  insert into gonderim (no, tur, plasiyer_id, ozet) values (p_no, p_tur, v_pl, left(p_ozet, 300)) on conflict do nothing;
  if not found then return jsonb_build_object('tamam', true, 'tekrar', true, 'hata', (select hata from gonderim where no = p_no and kullanici = auth.uid())); end if;
  if p_bekledi then
    perform set_config('app.bekledi', '1', true); -- para sahada alınmış, tahsilat sınırı yüzünden reddedilmez
    v_an := now() - make_interval(secs => least(greatest(coalesce(p_gecikme, 0), 0), 6 * 86400));
    v_gun := (v_an at time zone 'Europe/Istanbul')::date;
    -- Hesabı alınmış ya da kasası kapanmış güne sonradan para yazılmaz, bugüne yazılır
    if exists (select 1 from hesap_teslim h where h.plasiyer_id = v_pl and h.gun = v_gun) or (exists (select 1 from kasa_gunu k where k.gun = v_gun and k.kapandi is not null) and not exists (select 1 from plasiyer x where x.id = v_pl and x.hesap_verir)) then v_an := now(); end if;
  end if;
  v_gun := (v_an at time zone 'Europe/Istanbul')::date;
  begin
    if p_tur = 'teslim' then
      perform siparis_depozito_ekle(v_sip, p->'depozito');
      if p->>'iade' = 'true' and (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = v_sip) > 0 then raise exception 'Sipariş bu arada değişmiş. Listeyi yenileyip tekrar açın.'; end if;
      if jsonb_array_length(coalesce(p->'odemeler', '[]')) > 0 then perform siparis_teslim_parcali(v_sip, p->'odemeler', p->'satirlar');
      else perform siparis_teslim(v_sip, p->>'yontem', null, null, p->'satirlar'); end if;
      if v_an <> now() then
        update siparis set teslim_zamani = greatest(v_an, olusturuldu) where id = v_sip;
        update tahsilat set zaman = v_an where siparis_id = v_sip and zaman = now();
        update stok_hareket set zaman = v_an where siparis_id = v_sip and zaman = now();
        update masraf set gun = v_gun, zaman = v_an where siparis_id = v_sip;
      end if;
    elsif p_tur = 'ariza' then
      perform ariza_kapat(v_sip, p->>'cozum');
      if v_an <> now() then update siparis set teslim_zamani = greatest(v_an, olusturuldu) where id = v_sip; end if;
    elsif p_tur = 'tahsilat' then
      if not coalesce(v_tutar > 0, false) then raise exception 'Tutar girin'; end if;
      if coalesce(p->>'yontem', '') not in ('nakit', 'kart', 'havale', 'cek', 'indirim') then raise exception 'Geçersiz ödeme şekli'; end if;
      if p->>'yontem' in ('kart', 'havale') and nullif(p->>'pos_id', '') is null then raise exception 'Hangi banka olduğunu seçin'; end if;
      if not exists (select 1 from musteri where id = (p->>'musteri_id')::bigint) then raise exception 'Müşteri bulunamadı'; end if;
      if not coalesce(p->>'avans' = 'true', false) then perform tahsil_siniri_denetle((p->>'musteri_id')::bigint, null, v_tutar); end if;
      insert into tahsilat (musteri_id, tutar, yontem, pos_id, plasiyer_id, aciklama, avans, zaman) values ((p->>'musteri_id')::bigint, v_tutar, p->>'yontem',
        case when p->>'yontem' in ('kart', 'havale') then (p->>'pos_id')::int end, v_pl, coalesce(nullif(p->>'aciklama', ''), case when p->>'avans' = 'true' then 'Avans' else 'Cariden tahsilat' end), p->>'yontem' = 'kart' and coalesce(p->>'avans' = 'true', false), v_an);
    elsif p_tur = 'masraf' then
      if not coalesce(v_tutar > 0, false) or nullif(p->>'kalem_id', '') is null then raise exception 'Masraf kalemi ve tutar girin'; end if;
      if v_pl is null then raise exception 'Plasiyer seçin'; end if;
      if not p_bekledi then v_gun := coalesce(nullif(p->>'gun', '')::date, v_gun);
      elsif v_an <> now() then v_gun := least(coalesce(nullif(p->>'gun', '')::date, v_gun), v_gun);
        if exists (select 1 from hesap_teslim h where h.plasiyer_id = v_pl and h.gun = v_gun) then v_gun := bugun(); end if;
      end if;
      if plasiyer_mi() and v_gun not between bugun() - 6 and bugun() then raise exception 'Bu güne masraf girilmez'; end if;
      insert into masraf (gun, kalem_id, tutar, aciklama, odeme, plasiyer_id) values (v_gun, (p->>'kalem_id')::int, v_tutar, nullif(p->>'aciklama', ''), 'plasiyer_odedi', v_pl);
    else raise exception 'Bilinmeyen kayıt'; end if;
  exception when others then
    get stacked diagnostics v_hata = message_text, v_kod = returned_sqlstate;
    if not p_bekledi or v_kod ~ '^(08|40|53|55|57)' then raise; end if; -- geçici arıza: telefon yeniden dener
  end;
  if v_hata is not null then update gonderim set hata = v_hata, p = gonderim_yaz.p where no = p_no; end if;
  return jsonb_build_object('tamam', v_hata is null, 'hata', v_hata);
end $function$;

-- Günlük Kasa: teslimde siparişten fazla alınan para siparişten değil cariden tahsil sayılır (toplam ve balans değişmez)
create or replace function public.gunluk_kasa(p_gun date, p_depo integer default null::integer)
 returns table(plasiyer_id integer, personel text, ciro numeric, nakit numeric, banka numeric, cek numeric, indirim numeric, pos jsonb, siparisten_tahsil numeric, veresiye numeric, cariden_tahsil numeric, toplam_tahsilat numeric, balans numeric, masraf numeric, teslim_nakit numeric, fazla numeric)
 language sql
 stable
 set search_path to 'public'
as $function$
  with t as (
    select tt.id, coalesce(tt.plasiyer_id, 0) plasiyer_id, tt.siparis_id, tt.tutar, tt.yontem, tt.pos_id, (tt.siparis_id is not null) siparisten
    from tahsilat tt
    where tt.durum <> 'silindi' and tt.zaman >= gun_basi(p_gun) and tt.zaman < gun_basi(p_gun + 1)
  ), s as (
    select si.id, coalesce(si.plasiyer_id, 0) plasiyer_id, (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = si.id) tutar,
      (select coalesce(sum(t.tutar), 0) from t where t.siparis_id = si.id) alinan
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
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and siparisten and yontem <> 'indirim'), 0) sip_ham,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and not siparisten and yontem <> 'indirim'), 0) car_ham,
      coalesce((select sum(m.tutar) from masraf m where m.gun = p_gun and m.odeme = 'plasiyer_odedi' and m.plasiyer_id = p.id), 0) masraf
    from p
  )
  select plasiyer_id, personel, ciro, nakit, banka, cek, indirim, pos, sip_ham - fazla, veresiye, car_ham + fazla,
         sip_ham + car_ham toplam_tahsilat, sip_ham + car_ham - ciro balans,
         masraf, nakit - masraf teslim_nakit, fazla
  from satir order by plasiyer_id = 0, personel;
$function$;

-- GERİ ALMA: eski tanımlar 121_geri_alma.sql dosyasında; onu çalıştırıp tahsil_siniri, tahsil_siniri_ham ve tahsil_siniri_denetle silinir.
