-- İleri tarihli siparişler: saati gelene kadar plasiyere düşmez. Saati gelince ya kendiliğinden gider (ileri_otomatik)
-- ya da ofiste pencere açılır ve elle gönderilir. Bildirim de gönderildiği anda gider.
alter table public.siparis add column if not exists ileri_bekliyor boolean not null default false;
alter table public.siparis add column if not exists ileri_otomatik boolean not null default true;
create index if not exists siparis_ileri_idx on public.siparis (ileri_tarih) where ileri_bekliyor;

create or replace function public.siparis_ileri_isaretle() returns trigger language plpgsql set search_path to 'public' as $function$
begin
  new.ileri_bekliyor := new.ileri_tarih is not null and new.ileri_tarih > now();
  return new;
end $function$;
drop trigger if exists siparis_ileri_isaretle on public.siparis;
create trigger siparis_ileri_isaretle before insert or update of ileri_tarih on public.siparis for each row execute function siparis_ileri_isaretle();

create or replace function public.siparis_bildirim_tetik() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  if new.plasiyer_id is null or new.durum not in ('yeni', 'yolda') or new.ileri_bekliyor then return new; end if;
  if tg_op = 'UPDATE' and old.plasiyer_id is not distinct from new.plasiyer_id and not old.ileri_bekliyor then return new; end if;
  perform net.http_post(
    url := 'https://cmxqrhcakbifevavgtff.supabase.co/functions/v1/bildirim-gonder',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-yedek-anahtar', (select decrypted_secret from vault.decrypted_secrets where name = 'yedek_anahtar')),
    body := jsonb_build_object('siparis_id', new.id), timeout_milliseconds := 10000);
  return new;
exception when others then return new;
end $function$;
drop trigger if exists siparis_bildirim on public.siparis;
create trigger siparis_bildirim after insert or update of plasiyer_id, ileri_bekliyor, ileri_tarih on public.siparis for each row execute function siparis_bildirim_tetik();

-- Ofisten elle gönderme: bekleme süresi gönderildiği andan sayılsın diye tarih de şimdiye çekilir
create or replace function public.ileri_siparis_gonder(p_siparis bigint) returns void
language plpgsql set search_path to 'public' as $function$
begin
  update siparis set ileri_tarih = now() where id = p_siparis and ileri_bekliyor and durum in ('yeni', 'yolda');
  if not found then raise exception 'Bu sipariş zaten gönderilmiş ya da iptal edilmiş'; end if;
end $function$;
revoke execute on function public.ileri_siparis_gonder(bigint) from public, anon;
grant execute on function public.ileri_siparis_gonder(bigint) to authenticated;

-- Saati gelen otomatik siparişler (dakikada bir)
create or replace function public.ileri_siparis_bildir() returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  update siparis set ileri_bekliyor = false where ileri_bekliyor and ileri_otomatik and durum in ('yeni', 'yolda') and ileri_tarih <= now();
  get diagnostics n = row_count; return n;
end $function$;
revoke execute on function public.ileri_siparis_bildir() from public, anon, authenticated;
select cron.schedule('ileri-siparis-bildir', '* * * * *', 'select public.ileri_siparis_bildir()');

do $do$
declare d text; e text;
begin
  -- Sipariş kaydı: otomatik mi elle mi
  d := pg_get_functiondef('public.siparis_kaydet(jsonb)'::regprocedure);
  e := replace(replace(d, 'notlar, ileri_tarih, arayan_numara)', 'notlar, ileri_tarih, ileri_otomatik, arayan_numara)'),
    'nullif(p->>''ileri_tarih'','''')::timestamptz, v_arayan)', 'nullif(p->>''ileri_tarih'','''')::timestamptz, coalesce((p->>''ileri_otomatik'')::boolean, true), v_arayan)');
  if length(e) < length(d) + 60 then raise exception 'siparis_kaydet: beklenen metin yok'; end if;
  execute e;
  -- Müşteri tekrar arayınca plasiyere düşmemiş sipariş için uyarı gitmesin
  d := pg_get_functiondef('public.arama_tekrar_kontrol()'::regprocedure);
  e := replace(d, '(s.ileri_tarih is null or s.ileri_tarih < now() + interval ''2 hours'')', 'not s.ileri_bekliyor');
  if e = d then raise exception 'arama_tekrar_kontrol: beklenen metin yok'; end if;
  execute e;
  -- Plasiyer listesi
  d := pg_get_viewdef('public.plasiyer_siparisleri'::regclass, true);
  e := replace(d, '(s.ileri_tarih IS NULL OR s.ileri_tarih < gun_basi(bugun() + 1))', 'NOT s.ileri_bekliyor');
  if e = d then raise exception 'plasiyer_siparisleri: beklenen metin yok'; end if;
  execute 'create or replace view public.plasiyer_siparisleri with (security_invoker = true) as ' || e;
  -- Anasayfa: bugün açılanlar ve bugün gönderilen ileri tarihliler; saati bekleyenler İleri Tarihli penceresinde durur
  d := rtrim(pg_get_viewdef('public.bugunku_siparisler'::regclass, true), ';');
  if position('  WHERE s.olusturuldu >= ' in d) = 0 then raise exception 'bugunku_siparisler: beklenen metin yok'; end if;
  execute 'create or replace view public.bugunku_siparisler with (security_invoker = true) as ' || left(d, position('  WHERE s.olusturuldu >= ' in d) - 1) ||
    '  WHERE (not s.ileri_bekliyor or s.durum not in (''yeni'', ''yolda''))
        and (s.olusturuldu >= gun_basi(bugun()) or (s.ileri_tarih is not null and (s.durum in (''yeni'', ''yolda'') or s.teslim_zamani >= gun_basi(bugun()))))';
end $do$;
