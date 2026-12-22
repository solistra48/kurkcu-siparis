-- Araması kapalı plasiyer müşteri tablolarını da okuyamaz; yalnız kendi siparişlerinin ve tahsilatlarının müşterilerini görür (kısıtlayıcı kural, öteki kurallara ek).
create or replace function public.benim_musterilerim() returns setof bigint language sql stable security definer set search_path to '' as $$
  with ben as (select k.plasiyer_id id from public.personel k where k.user_id = auth.uid() and k.aktif)
  select s.musteri_id from public.siparis s where s.plasiyer_id = (select id from ben) union select t.musteri_id from public.tahsilat t where t.plasiyer_id = (select id from ben) $$;
create policy musteri_siniri on public.musteri as restrictive for select to authenticated using ((select musteri_arayabilir()) or id in (select benim_musterilerim()));
create policy musteri_siniri on public.adres as restrictive for select to authenticated using ((select musteri_arayabilir()) or musteri_id in (select benim_musterilerim()));
create policy musteri_siniri on public.musteri_telefon as restrictive for select to authenticated using ((select musteri_arayabilir()) or musteri_id in (select benim_musterilerim()));
create policy musteri_siniri on public.ozel_fiyat as restrictive for select to authenticated using ((select musteri_arayabilir()) or musteri_id in (select benim_musterilerim()));
create policy musteri_siniri on public.siparis as restrictive for select to authenticated using ((select musteri_arayabilir()) or plasiyer_id = (select benim_plasiyerim()) or musteri_id in (select benim_musterilerim()));
create policy musteri_siniri on public.tahsilat as restrictive for select to authenticated using ((select musteri_arayabilir()) or plasiyer_id = (select benim_plasiyerim()) or musteri_id in (select benim_musterilerim()));
-- Eski hesap hareketleri: ayrıca bakiyesi gizlenen müşteri plasiyere hiç açılmaz
create policy musteri_siniri on public.acilis_bakiye as restrictive for select to authenticated using ((select not plasiyer_mi()) or (((select musteri_arayabilir()) or musteri_id in (select benim_musterilerim())) and not bakiye_gizli(musteri_id)));
create policy musteri_siniri on public.aktarim_mava_hareket as restrictive for select to authenticated using ((select not plasiyer_mi()) or (((select musteri_arayabilir()) or musteri_id in (select benim_musterilerim())) and not bakiye_gizli(musteri_id)));
-- Aktarım listeleri (müşterilerin tam kopyası) ve gelen aramalar telefonda kullanılmaz
create policy yalniz_ofis on public.aktarim_musteri as restrictive for select to authenticated using ((select not plasiyer_mi()));
create policy yalniz_ofis on public.aktarim_adres as restrictive for select to authenticated using ((select not plasiyer_mi()));
create policy yalniz_ofis on public.aktarim_telefon as restrictive for select to authenticated using ((select not plasiyer_mi()));
create policy yalniz_ofis on public.arama as restrictive for select to authenticated using ((select not plasiyer_mi()));

-- Tahsilat kısıtlanmaz: araması kapalı plasiyer de tahsilat için müşteriyi bulur, ama telefonu ve adresi gelmez. Sipariş alma yetkiye bağlı. Gövdeler aynı kalır, yalnız denetim satırları değişir.
do $$
declare d text; y text;
begin
  d := pg_get_functiondef('public.musteri_ara(text)'::regprocedure);
  y := replace(d, '    (select numara from musteri_telefon t where t.musteri_id = i.id', '    (select numara from musteri_telefon t where musteri_arayabilir() and t.musteri_id = i.id');
  y := replace(y, '    (select metin from adres a where a.musteri_id = i.id', '    (select metin from adres a where musteri_arayabilir() and a.musteri_id = i.id');
  if length(y) <> length(d) + 2 * length('musteri_arayabilir() and ') then raise exception 'musteri_ara beklenen gibi değil'; end if;
  execute y;
  d := pg_get_functiondef('public.siparis_kaydet(jsonb)'::regprocedure);
  y := replace(d, 'if plasiyer_mi() then -- plasiyer yalnız kendine', 'if plasiyer_mi() and not musteri_arayabilir() then raise exception ''Sipariş alma yetkiniz kapalı. Merkezi arayın.''; end if;
  if plasiyer_mi() then -- plasiyer yalnız kendine');
  if y = d then raise exception 'siparis_kaydet beklenen gibi değil'; end if;
  execute y;
  -- Müşteri ekstresini yalnız yetki verilen plasiyer görür
  d := pg_get_functiondef('public.musteri_ekstre_ayrinti(bigint,integer)'::regprocedure);
  y := replace(d, 'case when bakiye_gizli(p_musteri) then null', 'case when bakiye_gizli(p_musteri) or (plasiyer_mi() and not musteri_arayabilir()) then null');
  if y = d then raise exception 'musteri_ekstre_ayrinti beklenen gibi değil'; end if;
  execute y;
end $$;

-- Plasiyer yalnız kendi siparişlerinin bildirimini alabilir
create or replace function public.cihaz_kaydet(p_token text, p_plasiyer integer, p_surum integer default 1) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not personel_mi() then raise exception 'Giriş gerekli'; end if;
  if plasiyer_mi() then p_plasiyer := benim_plasiyerim(); end if;
  insert into cihaz_token (token, kullanici, plasiyer_id, guncellendi, surum) values (p_token, auth.uid(), p_plasiyer, now(), p_surum)
  on conflict (token) do update set kullanici = auth.uid(), plasiyer_id = p_plasiyer, guncellendi = now(), surum = p_surum;
end $$;
alter policy kendi_cihazi on public.cihaz_token with check (kullanici = auth.uid() and (select personel_mi()) and ((select not plasiyer_mi()) or plasiyer_id = (select benim_plasiyerim())));
