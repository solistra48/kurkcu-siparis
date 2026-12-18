-- Telefondaki uygulamanın sürümü: 2 ve üstünde kendi bildirim sesleri var (yeni sipariş: su damlası, tekrar arama: arp)
alter table public.cihaz_token add column if not exists surum integer not null default 1;
drop function if exists public.cihaz_kaydet(text, integer);
create or replace function public.cihaz_kaydet(p_token text, p_plasiyer integer, p_surum integer default 1) returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  if not personel_mi() then raise exception 'Giriş gerekli'; end if;
  insert into cihaz_token (token, kullanici, plasiyer_id, guncellendi, surum) values (p_token, auth.uid(), p_plasiyer, now(), p_surum)
  on conflict (token) do update set kullanici = auth.uid(), plasiyer_id = p_plasiyer, guncellendi = now(), surum = p_surum;
end $function$;
