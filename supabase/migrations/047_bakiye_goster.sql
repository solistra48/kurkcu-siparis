-- Sipariş Al'daki "Plasiyer bakiyeyi görsün" kutusu: müşteride saklanır, kapalıysa plasiyer ekranlarında bakiye çıkmaz
alter table public.musteri add column if not exists bakiye_goster boolean not null default true;

-- Telefondaki ekranlar bunu kullanır: gizli müşteride boş döner
create or replace function public.plasiyer_bakiye(p_musteri bigint) returns numeric
language sql stable set search_path to 'public' as $function$
  select case when m.bakiye_goster then musteri_bakiye(m.id) end from musteri m where m.id = p_musteri
$function$;
revoke execute on function public.plasiyer_bakiye(bigint) from public, anon;
grant execute on function public.plasiyer_bakiye(bigint) to authenticated, service_role;

-- Plasiyer hesabıyla girilmişse sunucu da vermez
create or replace function public.bakiye_gizli(p_musteri bigint) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from personel where user_id = auth.uid() and rol = 'plasiyer') and exists (select 1 from musteri where id = p_musteri and not bakiye_goster)
$function$;
revoke execute on function public.bakiye_gizli(bigint) from public, anon;
grant execute on function public.bakiye_gizli(bigint) to authenticated, service_role;

create or replace function public.musteri_bakiye(p_musteri bigint) returns numeric
language sql stable set search_path to 'public' as $function$
  select case when bakiye_gizli(p_musteri) then null else
         coalesce((select tutar from acilis_bakiye where musteri_id = p_musteri), 0)
       + coalesce((select sum(ss.adet * ss.birim_fiyat) from siparis s join siparis_satir ss on ss.siparis_id = s.id where s.musteri_id = p_musteri and s.durum <> 'iptal'), 0)
       - coalesce((select sum(tutar) from tahsilat where musteri_id = p_musteri and durum <> 'silindi'), 0) end;
$function$;

do $do$
declare d text := pg_get_functiondef('public.musteri_ekstre(bigint)'::regprocedure);
begin
  if position('  from h order by zaman, sira;' in d) = 0 then raise exception 'musteri_ekstre: beklenen metin bulunamadı'; end if;
  execute replace(d, '  from h order by zaman, sira;', '  from h where not (select bakiye_gizli(p_musteri)) order by zaman, sira;');
end $do$;
