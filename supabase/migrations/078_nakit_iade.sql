-- Toplamı eksi sipariş (depozito iadesi): teslimde para müşteriye elden verilir. Plasiyerin masrafına yazılır, akşam vereceği nakitten düşer, müşterinin hesabı sıfırlanır.
alter table masraf add column siparis_id bigint references siparis(id);
create index masraf_siparis on masraf (siparis_id) where siparis_id is not null;
alter table tahsilat drop constraint tahsilat_tutar_check;
alter table tahsilat drop constraint tahsilat_yontem_check;
alter table tahsilat add constraint tahsilat_yontem_tutar check ((yontem = any (array['nakit','kart','havale','cek','indirim']) and tutar > 0) or (yontem = 'iade' and tutar < 0 and siparis_id is not null));

create function masraf_siparisli() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if old.siparis_id is not null and exists (select 1 from siparis where id = old.siparis_id and durum = 'teslim') then raise exception 'Bu masraf depozito iadesi siparişinden geldi. Silmek için Anasayfa''dan siparişin teslimini geri alın.'; end if;
  return old;
end $$;
create trigger masraf_siparisli before delete on masraf for each row execute function masraf_siparisli();

do $do$
declare d text; y text; f record;
begin
  d := pg_get_functiondef('siparis_teslim(bigint,text,numeric,integer,jsonb)'::regprocedure);
  y := replace(d, 'if p_yontem = ''cari'' and not s.cari_verilir then', 'if p_yontem = ''cari'' and not s.cari_verilir and (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = p_siparis) > 0 then');
  if y = d then raise exception 'teslim 1'; end if; d := y;
  y := replace(d, '  v_depo := siparis_deposu(p_siparis);', $x$  if v_tutar < 0 and p_yontem in ('kart', 'havale') then raise exception 'Depozito iadesi nakit verilir ya da müşterinin hesabına yazılır'; end if;
  if v_tutar < 0 and p_yontem = 'nakit' then
    insert into tahsilat (musteri_id, siparis_id, tutar, yontem, plasiyer_id, aciklama) values (s.musteri_id, p_siparis, v_tutar, 'iade', s.plasiyer_id, 'Depozito iadesi elden ödendi · fiş ' || s.fis_no);
    insert into masraf (gun, kalem_id, aciklama, tutar, odeme, plasiyer_id, siparis_id)
    values (bugun(), (select id from masraf_kalemi where ad_duz(ad) ~ 'DEPOZIT.*IADE' order by aktif desc, id limit 1), 'Fiş ' || s.fis_no || coalesce(' · ' || (select nullif(trim(concat_ws(' ', ad, soyad)), '') from musteri where id = s.musteri_id), ''), -v_tutar,
      case when exists (select 1 from plasiyer where id = s.plasiyer_id and hesap_verir) then 'plasiyer_odedi' else 'kasadan_nakit' end, s.plasiyer_id, p_siparis);
  end if;

  v_depo := siparis_deposu(p_siparis);$x$);
  if y = d then raise exception 'teslim 2'; end if; execute y;

  d := pg_get_functiondef('gonderim_yaz(uuid,text,jsonb,text,boolean,numeric)'::regprocedure);
  y := replace(d, 'perform siparis_depozito_ekle(v_sip, p->''depozito'');', 'perform siparis_depozito_ekle(v_sip, p->''depozito'');
      if p->>''iade'' = ''true'' and (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = v_sip) > 0 then raise exception ''Sipariş bu arada değişmiş. Listeyi yenileyip tekrar açın.''; end if;');
  if y = d then raise exception 'gonderim 1'; end if; d := y;
  y := replace(d, 'update stok_hareket set zaman = v_an where siparis_id = v_sip and zaman = now();', 'update stok_hareket set zaman = v_an where siparis_id = v_sip and zaman = now();
        update masraf set gun = v_gun, zaman = v_an where siparis_id = v_sip;');
  if y = d then raise exception 'gonderim 2'; end if; execute y;

  d := pg_get_functiondef('siparis_teslim_bozuldu()'::regprocedure);
  y := replace(d, '  update siparis_satir set', '  delete from masraf where siparis_id = new.id;
  update siparis_satir set');
  if y = d then raise exception 'bozuldu'; end if; execute y;

  d := pg_get_functiondef('tahsilat_duzenle(bigint,jsonb)'::regprocedure);
  y := replace(d, 'if t.durum <> ''islemde'' then', 'if t.yontem = ''iade'' then raise exception ''Elden ödenen depozito iadesi buradan değişmez. Anasayfa''''dan siparişin teslimini geri alın.''; end if;
  if t.durum <> ''islemde'' then');
  if y = d then raise exception 'duzenle'; end if; execute y;

  d := pg_get_functiondef('musteri_ekstre(bigint)'::regprocedure);
  y := replace(replace(d, 'when ''indirim'' then ''İndirim''', 'when ''indirim'' then ''İndirim'' when ''iade'' then ''Nakit iade'''), E'\n      0, t.tutar, coalesce(', E'\n      greatest(-t.tutar, 0), greatest(t.tutar, 0), coalesce(');
  if y !~ 'Nakit iade' or y !~ 'greatest\(-t.tutar' then raise exception 'ekstre'; end if; execute y;

  -- Ciro iade kadar zaten düştü; masrafa ikinci kez yazılmasın
  for f in select oid, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('yonetim_raporu', 'personel_raporu') loop
    d := pg_get_functiondef(f.oid);
    y := regexp_replace(d, 'from masraf( m)? where', 'from masraf\1 where siparis_id is null and', 'g');
    if y = d then raise exception '%', f.proname; end if; execute y;
  end loop;
  -- Son ödeme tarihi iadeden etkilenmesin
  d := pg_get_functiondef((select oid from pg_proc where pronamespace = 'public'::regnamespace and proname = 'musteri_bakiye_listesi'));
  y := replace(d, 'max(t.zaman) son from tahsilat t', 'max(t.zaman) filter (where t.yontem <> ''iade'') son from tahsilat t');
  if y = d then raise exception 'bakiye listesi'; end if; execute y;
  d := pg_get_functiondef((select oid from pg_proc where pronamespace = 'public'::regnamespace and proname = 'tahsilat_listeleri'));
  y := replace(d, 't.yontem <> ''indirim''', 't.yontem not in (''indirim'', ''iade'')');
  if y = d then raise exception 'listeler'; end if; execute y;
end $do$;
