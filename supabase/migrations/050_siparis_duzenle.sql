-- Sipariş Yönetimi'nden siparişin ürünleri, plasiyeri, belgesi ve notu tek işlemde değişir.
-- Ürünler yalnız teslim edilmemiş siparişte değişir: teslimde stok ve tahsilat yazıldığı için önce teslim geri alınmalı.
create or replace function public.siparis_duzenle(p_id bigint, p jsonb) returns void
language plpgsql set search_path to 'public' as $function$
declare s record; e jsonb; f record; v_urun int; v_adet numeric; v_fiyat numeric; v_satir bigint;
begin
  select * into s from siparis where id = p_id for update;
  if not found then raise exception 'Sipariş bulunamadı'; end if;
  if p ? 'satirlar' then
    if s.durum = 'teslim' then raise exception 'Teslim edilmiş siparişin ürünleri değişmez. Önce Anasayfa''dan teslimi geri alın.'; end if;
    if s.durum = 'iptal' then raise exception 'İptal edilmiş siparişin ürünleri değişmez'; end if;
    if jsonb_array_length(p->'satirlar') = 0 then raise exception 'Siparişte en az bir ürün kalmalı. Siparişi kapatmak için İptal''i kullanın.'; end if;
    delete from siparis_satir x where x.siparis_id = p_id and (
      not exists (select 1 from jsonb_array_elements(p->'satirlar') j where (j->>'urun_id')::int = x.urun_id)
      or exists (select 1 from siparis_satir y where y.siparis_id = p_id and y.urun_id = x.urun_id and y.id < x.id));
    for e in select * from jsonb_array_elements(p->'satirlar') loop
      v_urun := (e->>'urun_id')::int; v_adet := (e->>'adet')::numeric; v_fiyat := (e->>'fiyat')::numeric; -- fiyat yalnız elle değiştirildiyse gelir
      if v_adet is null or v_adet <= 0 then raise exception 'Adet sıfırdan büyük olmalı'; end if;
      if v_fiyat < 0 then raise exception 'Fiyat eksi olamaz'; end if;
      select * into f from fiyat_bul(s.musteri_id, v_urun);
      if not found then raise exception 'Ürün bulunamadı'; end if;
      select id into v_satir from siparis_satir where siparis_id = p_id and urun_id = v_urun;
      if found then
        update siparis_satir set adet = v_adet, birim_fiyat = coalesce(v_fiyat, birim_fiyat),
          fiyat_kaynagi = case when v_fiyat is null then fiyat_kaynagi when v_fiyat = f.fiyat then f.kaynak else 'elle' end where id = v_satir;
      else
        insert into siparis_satir (siparis_id, urun_id, adet, birim_fiyat, fiyat_kaynagi)
        values (p_id, v_urun, v_adet, coalesce(v_fiyat, f.fiyat), case when v_fiyat is null or v_fiyat = f.fiyat then f.kaynak else 'elle' end);
      end if;
    end loop;
  end if;
  if p ? 'plasiyer_id' then
    if s.durum in ('teslim', 'iptal') then raise exception 'Teslim ya da iptal edilmiş siparişte plasiyer değişmez'; end if;
    update siparis set plasiyer_id = (p->>'plasiyer_id')::int, depo_id = (select d.id from depo d where d.plasiyer_id = (p->>'plasiyer_id')::int order by d.id limit 1) where id = p_id;
  end if;
  -- Telefondaki liste siparişteki değişikliği duyunca yenilenir; ürün değişince de siparis satırı güncellenmiş olur
  update siparis set belge_tipi = coalesce(p->>'belge_tipi', belge_tipi), notlar = case when p ? 'notlar' then nullif(p->>'notlar', '') else notlar end where id = p_id;
end $function$;
revoke execute on function public.siparis_duzenle(bigint, jsonb) from public, anon;
grant execute on function public.siparis_duzenle(bigint, jsonb) to authenticated, service_role;
