-- Tahsilat Yönetimi: makbuz numarası ve çek/senet vadesi
alter table public.tahsilat add column if not exists makbuz_no text;
alter table public.tahsilat add column if not exists vade date;

-- Düzenleme tek işlemde yapılır; teslimde alınan ödemede siparişin ödeme şekli de birlikte değişir.
-- Onaylanmış, muhasebeleşmiş ya da silinmiş tahsilat değişmez (önce "İşleme al").
create or replace function public.tahsilat_duzenle(p_id bigint, p jsonb) returns void
language plpgsql set search_path to 'public' as $function$
declare t record;
begin
  select * into t from tahsilat where id = p_id for update;
  if not found then raise exception 'Tahsilat bulunamadı'; end if;
  if t.durum <> 'islemde' then raise exception 'Onaylanmış tahsilat değiştirilemez. Önce "İşleme al" deyin.'; end if;
  if p->>'yontem' = 'kart' and nullif(p->>'pos_id', '') is null then raise exception 'Kart ödemesinde banka (POS) seçilmeli'; end if;
  update tahsilat set tutar = (p->>'tutar')::numeric, yontem = p->>'yontem',
    pos_id = case when p->>'yontem' = 'kart' then (p->>'pos_id')::int end,
    plasiyer_id = nullif(p->>'plasiyer_id', '')::int, aciklama = nullif(p->>'aciklama', ''), makbuz_no = nullif(p->>'makbuz_no', ''),
    vade = case when p->>'yontem' = 'cek' then nullif(p->>'vade', '')::date end,
    zaman = case when nullif(p->>'gun', '') is null or (zaman at time zone 'Europe/Istanbul')::date = (p->>'gun')::date then zaman
                 else ((p->>'gun')::date + time '12:00') at time zone 'Europe/Istanbul' end
  where id = p_id;
  if t.siparis_id is not null and p->>'yontem' in ('nakit', 'kart', 'havale') then
    update siparis set odeme_yontemi = p->>'yontem', pos_id = case when p->>'yontem' = 'kart' then (p->>'pos_id')::int end where id = t.siparis_id;
  end if;
end $function$;

-- Toplu durum değişikliği. Teslimde alınan ödeme buradan silinmez: sipariş "ödendi" görünürken borç açılırdı.
create or replace function public.tahsilat_durum(p_idler bigint[], p_durum text) returns integer
language plpgsql set search_path to 'public' as $function$
declare n integer;
begin
  if p_durum not in ('islemde', 'onaylandi', 'muhasebelesti', 'silindi') then raise exception 'Geçersiz durum'; end if;
  if p_durum = 'silindi' then
    if exists (select 1 from tahsilat where id = any(p_idler) and siparis_id is not null) then
      raise exception 'Seçilenlerde teslimde alınan ödeme var. Onu silmek için Anasayfa''dan siparişin teslimini geri alın.';
    end if;
    if exists (select 1 from tahsilat where id = any(p_idler) and durum in ('onaylandi', 'muhasebelesti')) then
      raise exception 'Onaylanmış tahsilat silinemez. Önce "İşleme al" deyin.';
    end if;
  elsif p_durum in ('onaylandi', 'muhasebelesti') and exists (select 1 from tahsilat where id = any(p_idler) and durum = 'silindi') then
    raise exception 'Silinmiş tahsilat onaylanamaz. Önce "İşleme al" ile geri getirin.';
  end if;
  update tahsilat set durum = p_durum where id = any(p_idler) and durum <> p_durum;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.tahsilat_duzenle(bigint, jsonb), public.tahsilat_durum(bigint[], text) from public, anon;
grant execute on function public.tahsilat_duzenle(bigint, jsonb), public.tahsilat_durum(bigint[], text) to authenticated, service_role;
