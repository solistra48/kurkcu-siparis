-- Müşteri ekstresi: sipariş satırlarına gittiği adres, sonuca müşterinin adres sayısı eklendi. Tutar ve bakiye hesabı değişmez, yalnız bilgi.
do $d$
declare v text := pg_get_functiondef('public.musteri_ekstre_ayrinti(bigint,integer)'::regprocedure);
  e1 text := $$'satirlar', satirlar) order by no desc)$$; e2 text := $$jsonb_build_object('toplam',$$;
begin
  if position('''adres_id''' in v) > 0 then return; end if;
  if position(e1 in v) = 0 or position(e2 in v) = 0 then raise exception 'Beklenen satır bulunamadı'; end if;
  v := replace(v, e1, $$'satirlar', satirlar) || coalesce((select jsonb_build_object('adres_id', ad.id, 'adres', jsonb_build_object('tip', ad.tip, 'metin', ad.metin))
      from siparis sa join adres ad on ad.id = sa.adres_id where b.kaynak = 2 and b.islem = 'Sipariş' and sa.id = b.sira / 2), '{}') order by no desc)$$);
  execute replace(v, e2, $$jsonb_build_object('adres_sayisi', (select count(*) from adres where musteri_id = p_musteri), 'toplam',$$);
end $d$;
