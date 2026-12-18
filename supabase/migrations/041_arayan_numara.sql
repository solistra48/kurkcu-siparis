-- Müşteri dükkanı hangi numaradan aradıysa siparişe yazılır; plasiyer o numarayı görür ve arar
create or replace function public.numara_duz(n text) returns text language sql immutable set search_path to '' as
$$ select case when length(d) >= 10 then '0' || right(d, 10) end from (select regexp_replace(coalesce(n, ''), '\D', '', 'g') d) x $$;

alter table public.siparis add column if not exists arayan_numara text;
comment on column public.siparis.arayan_numara is 'Müşterinin dükkanı son aradığı numara (0 ile başlayan 11 hane)';
update public.siparis s set arayan_numara = public.numara_duz(a.numara) from public.arama a where a.siparis_id = s.id and s.arayan_numara is null;

create or replace function public.siparis_kaydet(p jsonb) returns table(siparis_id bigint, fis_no bigint)
language plpgsql set search_path to 'public' as $function$
#variable_conflict use_column
declare
  v_id bigint; v_fis bigint; v_musteri bigint := (p->>'musteri_id')::bigint;
  v_cari bool; s jsonb; f record; v_arama bigint; v_arayan text := numara_duz(p->>'arayan');
begin
  select m.cari_verilir into v_cari from musteri m where m.id = v_musteri;
  if v_cari is null then raise exception 'Müşteri bulunamadı'; end if;
  if p->>'odeme_durumu' = 'cari' and not v_cari then
    raise exception 'Bu müşteriye veresiye (cari) verilmez';
  end if;
  if jsonb_array_length(coalesce(p->'satirlar','[]'::jsonb)) = 0 then raise exception 'Sepet boş'; end if;

  -- Ekran numarayı bildirdiyse o aramaya, bildirmediyse müşterinin son iki saatteki aramasına bağlanır
  select a.id, coalesce(v_arayan, numara_duz(a.numara)) into v_arama, v_arayan from arama a
  where a.siparis_id is null and a.zaman > now() - interval '2 hours'
    and case when v_arayan is not null then numara_duz(a.numara) = v_arayan
        else exists (select 1 from musteri_telefon t where t.musteri_id = v_musteri and numara_duz(t.numara) = numara_duz(a.numara)) end
  order by a.zaman desc limit 1;
  if not found then v_arayan := numara_duz(p->>'arayan'); end if;

  insert into siparis (musteri_id, adres_id, plasiyer_id, depo_id, odeme_durumu, odeme_yontemi, pos_id, belge_tipi, dna_sifresi, notlar, ileri_tarih, arayan_numara)
  values (v_musteri, nullif(p->>'adres_id','')::bigint, nullif(p->>'plasiyer_id','')::int,
          (select d.id from depo d where d.plasiyer_id = nullif(p->>'plasiyer_id','')::int order by d.id limit 1),
          coalesce(p->>'odeme_durumu','tahsil_edilecek'), nullif(p->>'odeme_yontemi',''), nullif(p->>'pos_id','')::int,
          coalesce(p->>'belge_tipi','belgesiz'),
          nullif(p->>'dna_sifresi',''), nullif(p->>'notlar',''), nullif(p->>'ileri_tarih','')::timestamptz, v_arayan)
  returning siparis.id, siparis.fis_no into v_id, v_fis;

  for s in select * from jsonb_array_elements(p->'satirlar') loop
    select * into f from fiyat_bul(v_musteri, (s->>'urun_id')::int);
    insert into siparis_satir (siparis_id, urun_id, adet, birim_fiyat, fiyat_kaynagi)
    values (v_id, (s->>'urun_id')::int, (s->>'adet')::numeric,
            coalesce((s->>'elle_fiyat')::numeric, f.fiyat),
            case when s ? 'elle_fiyat' then 'elle' else f.kaynak end);
  end loop;

  update arama ar set siparis_id = v_id where ar.id = v_arama;
  return query select v_id, v_fis;
end $function$;

-- Tekrar arayınca, bu kez başka numaradan aradıysa plasiyer yeni numarayı görsün
drop function if exists public.siparis_tekrar_aradi(bigint);
create or replace function public.siparis_tekrar_aradi(p_siparis bigint, p_arayan text default null) returns void
language sql set search_path to 'public' as $function$
  update siparis set arayan_numara = numara_duz(p_arayan) where id = p_siparis and numara_duz(p_arayan) is not null;
  insert into siparis_uyari (siparis_id)
  select p_siparis where not exists (select 1 from siparis_uyari u where u.siparis_id = p_siparis and u.zaman > now() - interval '2 minutes')
$function$;
revoke execute on function public.siparis_tekrar_aradi(bigint, text) from public, anon;
grant execute on function public.siparis_tekrar_aradi(bigint, text) to authenticated, service_role;

create or replace view public.plasiyer_siparisleri with (security_invoker = true) as
 select s.id, s.fis_no, s.durum, s.odeme_durumu, s.olusturuldu, s.teslim_zamani, s.ileri_tarih, s.notlar, s.plasiyer_id,
    m.id as musteri_id, trim(both from coalesce(m.ad, '') || ' ' || coalesce(m.soyad, '')) as musteri, m.cari_verilir,
    a.id as adres_id, a.metin as adres, a.tarif, a.apartman, a.dis_kapi, a.ic_kapi, a.enlem, a.boylam, se.ad as semt, ma.ad as mahalle,
    (select t.numara from musteri_telefon t where t.musteri_id = m.id order by t.ana desc limit 1) as telefon,
    (select string_agg(u.ad || ' ×' || trim(both from to_char(ss.adet, 'FM999990.##')), ', ') from siparis_satir ss join urun u on u.id = ss.urun_id where ss.siparis_id = s.id) as urunler,
    (select coalesce(sum(ss.adet * ss.birim_fiyat), 0::numeric) from siparis_satir ss where ss.siparis_id = s.id) as tutar,
    s.odeme_yontemi,
    (select count(*) from siparis_uyari u where u.siparis_id = s.id)::integer as tekrar_arama,
    (select max(u.zaman) from siparis_uyari u where u.siparis_id = s.id) as son_arama,
    s.tip, s.cozum, s.arayan_numara
   from siparis s
     left join musteri m on m.id = s.musteri_id
     left join adres a on a.id = s.adres_id
     left join semt se on se.id = a.semt_id
     left join mahalle ma on ma.id = a.mahalle_id
  where (s.durum = any (array['yeni', 'yolda']) and (s.ileri_tarih is null or s.ileri_tarih < gun_basi(bugun() + 1)))
     or (s.durum = 'teslim' and s.teslim_zamani >= gun_basi(bugun()));
