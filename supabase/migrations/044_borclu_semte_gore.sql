-- Bölge kalktı: borçlu / bakiye listesi müşterinin semtine ve o semte giden plasiyere bakar.
-- Dönen sütunun adı açık sekmeler ve eski uygulama bozulmasın diye "bolge" kaldı, içinde semtin adı var.
-- bolge tablosu ve bolge_id sütunları silinmedi, kullanılmıyor.
create or replace function public.borclu_listesi(p_plasiyer integer default null)
 returns table(musteri_id bigint, ad text, gsm text, bakiye numeric, bolge text, plasiyer_id integer, son_odeme timestamptz)
 language sql stable set search_path to 'public' as $function$
  select l.musteri_id, l.ad, l.gsm, l.bakiye, l.bolge, l.plasiyer_id, l.son_odeme
  from musteri_bakiye_listesi('borclu', p_plasiyer) with ordinality l order by l.ordinality
$function$;

create or replace function public.musteri_bakiye_listesi(p_tur text default 'borclu', p_plasiyer integer default null)
 returns table(musteri_id bigint, ad text, gsm text, bakiye numeric, bolge text, plasiyer_id integer, son_odeme timestamptz, son_satis timestamptz)
 language sql stable set search_path to 'public' as $function$
  with borc as (
    select s.musteri_id, sum(ss.adet * ss.birim_fiyat) tutar, max(s.olusturuldu) son
    from siparis s join siparis_satir ss on ss.siparis_id = s.id where s.durum <> 'iptal' group by 1
  ), odeme as (
    select t.musteri_id, sum(t.tutar) tutar, max(t.zaman) son from tahsilat t where t.durum <> 'silindi' group by 1
  ), bakiye as (
    select coalesce(b.musteri_id, o.musteri_id, a.musteri_id) musteri_id,
      coalesce(a.tutar, 0) + coalesce(b.tutar, 0) - coalesce(o.tutar, 0) bakiye, o.son son_odeme, b.son son_satis
    from borc b full join odeme o on o.musteri_id = b.musteri_id
    full join acilis_bakiye a on a.musteri_id = coalesce(b.musteri_id, o.musteri_id)
  ), yer as (
    select distinct on (a.musteri_id) a.musteri_id, se.ad semt, p.id plasiyer_id
    from adres a left join semt se on se.id = a.semt_id left join plasiyer p on p.id = se.plasiyer_id and p.aktif
    order by a.musteri_id, a.varsayilan desc nulls last, a.mava_sira nulls last, a.id
  )
  select m.id, trim(coalesce(nullif(m.unvan, ''), concat_ws(' ', m.ad, m.soyad))),
    (select t.numara from musteri_telefon t where t.musteri_id = m.id order by (t.numara ~ '^05') desc, t.ana desc nulls last limit 1),
    b.bakiye, y.semt, y.plasiyer_id, b.son_odeme, b.son_satis
  from bakiye b join musteri m on m.id = b.musteri_id left join yer y on y.musteri_id = m.id
  where (case p_tur when 'borclu' then b.bakiye > 0.009 when 'alacakli' then b.bakiye < -0.009 else abs(b.bakiye) > 0.009 end)
    and (p_plasiyer is null or y.plasiyer_id = p_plasiyer)
  order by abs(b.bakiye) desc, m.mava_kodu nulls last, m.id
$function$;
