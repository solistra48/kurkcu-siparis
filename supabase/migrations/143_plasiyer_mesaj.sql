-- Merkezden plasiyere tek yönlü anlık mesaj. Her alıcı için bir satır; telefon bildirimi bildirim-gonder ile gider. Plasiyer cevap yazamaz, yalnız "Tamam" der.
create table if not exists public.plasiyer_mesaj (
  id bigint generated always as identity primary key,
  plasiyer_id integer not null references public.plasiyer(id) on delete cascade,
  metin text not null check (length(btrim(metin)) between 1 and 300),
  zaman timestamptz not null default now(), gonderen uuid default auth.uid(), goruldu timestamptz
);
create index if not exists plasiyer_mesaj_kisi on public.plasiyer_mesaj (plasiyer_id, zaman desc);
create index if not exists plasiyer_mesaj_zaman on public.plasiyer_mesaj (zaman desc);
alter table public.plasiyer_mesaj enable row level security;
revoke all on public.plasiyer_mesaj from anon, authenticated;
grant select on public.plasiyer_mesaj to authenticated;
drop policy if exists okur on public.plasiyer_mesaj;
create policy okur on public.plasiyer_mesaj for select to authenticated
  using ((select personel_mi()) and (not (select plasiyer_mi()) or plasiyer_id = (select benim_plasiyerim())));

-- Mesaj gönderilebilecek kişiler: uygulamaya girişi olan plasiyerler. telefon = bildirim gidecek kayıtlı telefonu var mı
create or replace function public.mesaj_alicilar() returns table (id integer, ad text, telefon boolean) language plpgsql stable security definer set search_path to 'public' as $fn$
begin
  if not personel_mi() or plasiyer_mi() then raise exception 'Mesajı yalnız merkez gönderir'; end if;
  return query select p.id, p.ad, exists (select 1 from cihaz_token c where c.plasiyer_id = p.id) from plasiyer p
    where p.aktif and exists (select 1 from personel k where k.plasiyer_id = p.id and k.aktif and k.rol = 'plasiyer') order by p.ad;
end $fn$;

create or replace function public.mesaj_gonder(p_plasiyerler integer[], p_metin text) returns integer language plpgsql security definer set search_path to 'public' as $fn$
declare v_id bigint; v_pl int; n int := 0;
begin
  if not personel_mi() or plasiyer_mi() then raise exception 'Mesajı yalnız merkez gönderir'; end if;
  if length(btrim(coalesce(p_metin, ''))) = 0 then raise exception 'Mesajı yazın'; end if;
  if length(btrim(p_metin)) > 300 then raise exception 'Mesaj en fazla 300 harf olabilir'; end if;
  for v_pl in select a.id from mesaj_alicilar() a where a.id = any (p_plasiyerler) loop
    insert into plasiyer_mesaj (plasiyer_id, metin) values (v_pl, btrim(p_metin)) returning id into v_id;
    n := n + 1;
    begin
      perform net.http_post(
        url := 'https://cmxqrhcakbifevavgtff.supabase.co/functions/v1/bildirim-gonder',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-yedek-anahtar', (select decrypted_secret from vault.decrypted_secrets where name = 'yedek_anahtar')),
        body := jsonb_build_object('mesaj_id', v_id), timeout_milliseconds := 10000);
    exception when others then null; -- bildirim gidemese de mesaj uygulamada görünür
    end;
  end loop;
  if n = 0 then raise exception 'Mesaj gidecek kişi seçilmedi'; end if;
  return n;
end $fn$;

create or replace function public.mesaj_goruldu(p_id bigint) returns void language sql security definer set search_path to 'public' as $fn$
  update plasiyer_mesaj set goruldu = now() where id = p_id and goruldu is null and plasiyer_id = benim_plasiyerim();
$fn$;
revoke all on function public.mesaj_alicilar(), public.mesaj_gonder(integer[], text), public.mesaj_goruldu(bigint) from public, anon;
grant execute on function public.mesaj_alicilar(), public.mesaj_gonder(integer[], text), public.mesaj_goruldu(bigint) to authenticated;

do $d$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'plasiyer_mesaj') then
    alter publication supabase_realtime add table public.plasiyer_mesaj; end if;
end $d$;
