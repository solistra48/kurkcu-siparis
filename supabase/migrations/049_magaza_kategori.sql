-- Mağaza Satış'ta kategori (müşteri grubu) seçimi: fiyat o grubun fiyatından gelir, satışta hangi kategori olduğu saklanır
alter table public.siparis add column if not exists satis_grubu_id int references public.musteri_grubu(id);

create or replace function public.magaza_satis(p jsonb) returns bigint
language plpgsql set search_path to 'public' as $function$
declare v_musteri bigint; v_adres bigint; v_plasiyer int; v_id bigint; v_fis bigint; v_tup jsonb; v_grup int := nullif(p->>'grup_id', '')::int; v_satirlar jsonb;
begin
  if p->>'yontem' not in ('nakit', 'kart', 'havale') then raise exception 'Mağaza satışı peşin yapılır: nakit, kart ya da banka seçin'; end if;
  if v_grup is not null and not exists (select 1 from musteri_grubu where id = v_grup) then raise exception 'Kategori bulunamadı'; end if;
  select id into v_musteri from musteri where mava_kodu = '39903'; -- MAĞAZA SATIŞ
  if not found then raise exception 'MAĞAZA SATIŞ müşterisi bulunamadı'; end if;
  select id into v_adres from adres where musteri_id = v_musteri order by varsayilan desc, id limit 1;
  select id into v_plasiyer from plasiyer where ad = 'Dükkan Hesabı' limit 1;
  if not found then raise exception 'Dükkan Hesabı bulunamadı'; end if;

  -- Elle fiyat yazılmamış ürüne kategorinin fiyatı verilir (fiyatı sunucu bulur, ekrandan gelene güvenilmez)
  select jsonb_agg(case when e ? 'elle_fiyat' or g.fiyat is null then e else e || jsonb_build_object('elle_fiyat', g.fiyat) end) into v_satirlar
  from jsonb_array_elements(p->'satirlar') e left join grup_fiyat g on g.grup_id = v_grup and g.urun_id = (e->>'urun_id')::int;

  select k.siparis_id, k.fis_no into v_id, v_fis from siparis_kaydet(jsonb_build_object(
    'musteri_id', v_musteri, 'adres_id', v_adres, 'plasiyer_id', v_plasiyer, 'odeme_yontemi', p->>'yontem', 'pos_id', p->>'pos_id',
    'notlar', p->>'notlar', 'satirlar', coalesce(v_satirlar, '[]'::jsonb))) k;
  update siparis set satis_grubu_id = v_grup where id = v_id;
  update siparis_satir ss set fiyat_kaynagi = 'grup' from jsonb_array_elements(p->'satirlar') e join grup_fiyat g on g.grup_id = v_grup and g.urun_id = (e->>'urun_id')::int
  where ss.siparis_id = v_id and ss.urun_id = g.urun_id and not e ? 'elle_fiyat';

  select jsonb_agg(jsonb_build_object('satir_id', ss.id, 'arizali', 0,
      'bos', case when coalesce(e->>'tup', 'bos') = 'bos' then ss.adet else 0 end,
      'depozitli', case when e->>'tup' = 'depozitli' then ss.adet else 0 end,
      'emanet', case when e->>'tup' = 'emanet' then ss.adet else 0 end)) into v_tup
  from siparis_satir ss join jsonb_array_elements(p->'satirlar') e on (e->>'urun_id')::int = ss.urun_id where ss.siparis_id = v_id;

  perform siparis_teslim(v_id, p->>'yontem', null, nullif(p->>'pos_id', '')::int, v_tup);
  return v_fis;
end $function$;
