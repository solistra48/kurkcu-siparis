-- Plasiyer, kendi siparişindeki adresin kayıtlı konumunu da değiştirebilir (eskiden "merkezi arayın" diyordu). Telefonda önce onay sorulur.
create or replace function public.adres_konum_kaydet(p_adres bigint, p_enlem double precision, p_boylam double precision)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is not null and not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if plasiyer_mi() and not exists (select 1 from siparis where adres_id = p_adres and plasiyer_id = benim_plasiyerim()) then raise exception 'Bu adres sizin siparişinizde değil'; end if;
  update adres set enlem = p_enlem, boylam = p_boylam, konum_kaynak = 'plasiyer', konum_tarihi = now() where id = p_adres;
end $function$;
