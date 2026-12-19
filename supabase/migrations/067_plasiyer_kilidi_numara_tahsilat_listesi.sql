-- 1) Plasiyer hiçbir kaydı değiştiremez, silemez. Yeni kayıt (kendi tahsilatı, masrafı) açar; teslim, sipariş, sayım gibi işler denetleyen işlevlerle yazılır.
create function public.plasiyer_mi() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.personel where user_id = auth.uid() and rol = 'plasiyer') $$;
create function public.benim_plasiyerim() returns int language sql stable security definer set search_path to '' as $$
  select plasiyer_id from public.personel where user_id = auth.uid() and aktif $$;
-- Sipariş plasiyerinse (ya da ofisse) geçer; sunucunun kendi işlerinde oturum yoktur
create function public.yetki_siparis(p_siparis bigint) returns void language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null then return; end if;
  if not public.personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if public.plasiyer_mi() and not exists (select 1 from public.siparis where id = p_siparis and plasiyer_id = public.benim_plasiyerim()) then raise exception 'Bu sipariş sizin değil. Merkezi arayın.'; end if;
end $$;

do $$
declare r record; d text; y text;
begin
  for r in select * from (values
    ('siparis_teslim', 'perform yetki_siparis(p_siparis);'),
    ('siparis_teslim_parcali', 'perform yetki_siparis(p_siparis);'),
    ('ariza_kapat', 'perform yetki_siparis(p_siparis);'),
    ('siparis_kaydet', $x$if auth.uid() is not null and not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if plasiyer_mi() then -- plasiyer yalnız kendine, liste fiyatından sipariş açar
    p := p || jsonb_build_object('plasiyer_id', benim_plasiyerim(), 'depo_id', null, 'satirlar', (select coalesce(jsonb_agg(e - 'elle_fiyat'), '[]') from jsonb_array_elements(coalesce(p->'satirlar', '[]')) e));
  end if;$x$),
    ('talep_sonuclandir', $x$if plasiyer_mi() then raise exception 'Talebi değiştirmek için merkezi arayın'; end if;$x$)
  ) v(ad, ek) loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.ad;
    y := regexp_replace(d, E'\nbegin\n', E'\nbegin\n  ' || replace(r.ek, '\', '\\') || E'\n');
    if y = d then raise exception 'eklenemedi: %', r.ad; end if;
    execute y;
  end loop;
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'depo_sayim_gonder';
  y := replace(d, 'perform pg_advisory_xact_lock(54, v_depo);', $x$perform pg_advisory_xact_lock(54, v_depo);
  if plasiyer_mi() and exists (select 1 from depo_sayim_gonderim g where g.gun = v_gun and g.depo_id = v_depo) then
    -- Bağlantı koptuğu için aynısı yeniden geldiyse sessizce kabul edilir
    if not exists (select 1 from jsonb_array_elements(p->'satirlar') e left join depo_sayim s on s.gun = v_gun and s.depo_id = v_depo and s.urun_id = (e->>'urun_id')::int
      where (e->>'dolu' is not null and s.dolu is distinct from (e->>'dolu')::int) or (e->>'bos' is not null and s.bos is distinct from (e->>'bos')::int)) then return; end if;
    raise exception 'Bu günün sayımı gönderilmiş. Düzeltme için merkezi arayın.';
  end if;$x$);
  if y = d then raise exception 'sayım kilidi eklenemedi'; end if;
  execute y;
end $$;
alter function public.siparis_teslim(bigint, text, numeric, int, jsonb) security definer;
alter function public.siparis_teslim_parcali(bigint, jsonb, jsonb) security definer;
alter function public.ariza_kapat(bigint, text) security definer;
alter function public.siparis_kaydet(jsonb) security definer;
alter function public.depo_sayim_gonder(jsonb) security definer;

create function public.siparis_yolda(p_siparis bigint) returns void language plpgsql security definer set search_path to 'public' as $$
begin perform yetki_siparis(p_siparis); update siparis set durum = 'yolda' where id = p_siparis and durum = 'yeni'; end $$;

create or replace function public.adres_konum_kaydet(p_adres bigint, p_enlem double precision, p_boylam double precision) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if plasiyer_mi() then
    if not exists (select 1 from siparis where adres_id = p_adres and plasiyer_id = benim_plasiyerim()) then raise exception 'Bu adres sizin siparişinizde değil'; end if;
    if exists (select 1 from adres where id = p_adres and enlem is not null) then raise exception 'Bu adresin konumu kayıtlı. Değiştirmek için merkezi arayın.'; end if;
  end if;
  update adres set enlem = p_enlem, boylam = p_boylam, konum_kaynak = 'plasiyer', konum_tarihi = now() where id = p_adres;
end $$;
create or replace function public.siparis_tekrar_aradi(p_siparis bigint, p_arayan text default null) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  update siparis set arayan_numara = numara_duz(p_arayan) where id = p_siparis and numara_duz(p_arayan) is not null;
  insert into siparis_uyari (siparis_id)
  select p_siparis where not exists (select 1 from siparis_uyari u where u.siparis_id = p_siparis and u.zaman > now() - interval '2 minutes');
end $$;

do $$
declare t record;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'cihaz_token' loop
    execute format('create policy plasiyer_degistiremez on public.%I as restrictive for update to authenticated using (not (select public.plasiyer_mi()))', t.relname);
    execute format('create policy plasiyer_silemez on public.%I as restrictive for delete to authenticated using (not (select public.plasiyer_mi()))', t.relname);
    if t.relname = 'tahsilat' then
      execute $x$create policy plasiyer_ekler on public.tahsilat as restrictive for insert to authenticated with check (not (select public.plasiyer_mi())
        or (plasiyer_id = (select public.benim_plasiyerim()) and siparis_id is null and durum = 'islemde' and zaman between now() - interval '10 minutes' and now() + interval '10 minutes'))$x$;
    elsif t.relname = 'masraf' then
      execute $x$create policy plasiyer_ekler on public.masraf as restrictive for insert to authenticated with check (not (select public.plasiyer_mi())
        or (plasiyer_id = (select public.benim_plasiyerim()) and odeme = 'plasiyer_odedi' and gun between public.bugun() - 6 and public.bugun()))$x$;
    elsif t.relname not in ('sorun_kaydi', 'bildirim_log') then
      execute format('create policy plasiyer_ekleyemez on public.%I as restrictive for insert to authenticated with check (not (select public.plasiyer_mi()))', t.relname);
    end if;
  end loop;
end $$;

-- 2) Aynı numara ikinci bir müşteriye yazılamaz (MAVA'dan gelen eski ortak numaralara dokunulmaz)
create function public.numara_sahibi(p_numara text) returns table(id bigint, ad text, semt text, aktif boolean) language sql stable set search_path to 'public' as $$
  select m.id, trim(coalesce(nullif(m.unvan, ''), concat_ws(' ', m.ad, m.soyad))),
    (select s.ad from adres a join semt s on s.id = a.semt_id where a.musteri_id = m.id order by a.varsayilan desc nulls last, a.id limit 1), m.aktif
  from musteri_telefon t join musteri m on m.id = t.musteri_id where t.numara = p_numara order by m.aktif desc, m.id $$;
create function public.musteri_telefon_tek() returns trigger language plpgsql set search_path to 'public' as $$
declare v text;
begin
  select n.ad into v from numara_sahibi(new.numara) n where n.id <> new.musteri_id limit 1;
  if v is not null then raise exception 'Bu numara % adına kayıtlı', v; end if;
  return new;
end $$;
create trigger musteri_telefon_tek before insert or update of numara, musteri_id on public.musteri_telefon for each row execute function public.musteri_telefon_tek();
-- Müşteri, adres ve telefon birlikte açılır; biri olmazsa hiçbiri kalmaz
create function public.musteri_ekle(p jsonb) returns bigint language plpgsql set search_path to 'public' as $$
declare v bigint; n text := nullif(p->>'telefon', '');
begin
  if nullif(trim(p->>'ad'), '') is null then raise exception 'Ad gerekli'; end if;
  if n is not null and n !~ '^0\d{10}$' then raise exception 'Telefon 11 haneli olmalı (0 ile başlayan)'; end if;
  if n is not null then perform pg_advisory_xact_lock(67, hashtext(n)); end if;
  insert into musteri (ad, soyad, cari_verilir, grup_id) values (trim(p->>'ad'), nullif(trim(p->>'soyad'), ''), false, nullif(p->>'grup_id', '')::int) returning id into v;
  insert into adres (musteri_id, metin, tarif, semt_id, varsayilan) values (v, nullif(trim(p->>'metin'), ''), nullif(trim(p->>'tarif'), ''), nullif(p->>'semt_id', '')::int, true);
  if n is not null then insert into musteri_telefon (numara, musteri_id, ana) values (n, v, true); end if;
  return v;
end $$;

-- 3) Tahsilatçı (Ali Büttel) borçlulardan seçer, gönderir; liste merkezin ana sayfasına düşer, fatura hazırlanır
create table public.tahsilat_listesi (
  id bigint generated always as identity primary key, plasiyer_id int not null references public.plasiyer(id), notu text,
  gonderildi timestamptz not null default now(), gonderen uuid default auth.uid(), kapandi timestamptz);
create unique index tahsilat_listesi_acik on public.tahsilat_listesi (plasiyer_id) where kapandi is null;
create table public.tahsilat_listesi_satir (
  liste_id bigint not null references public.tahsilat_listesi(id) on delete cascade, musteri_id bigint not null references public.musteri(id) on delete cascade,
  eklendi timestamptz not null default now(), hazir boolean not null default false, primary key (liste_id, musteri_id));
alter table public.tahsilat_listesi enable row level security; alter table public.tahsilat_listesi_satir enable row level security;
revoke all on public.tahsilat_listesi, public.tahsilat_listesi_satir from anon, authenticated;
grant select, update, delete on public.tahsilat_listesi, public.tahsilat_listesi_satir to authenticated;
create policy ofis on public.tahsilat_listesi for all to authenticated using (public.personel_mi() and not public.plasiyer_mi()) with check (public.personel_mi() and not public.plasiyer_mi());
create policy ofis on public.tahsilat_listesi_satir for all to authenticated using (public.personel_mi() and not public.plasiyer_mi()) with check (public.personel_mi() and not public.plasiyer_mi());

create function public.tahsilatci_mi() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.personel k join public.plasiyer p on p.id = k.plasiyer_id where k.user_id = auth.uid() and k.aktif and p.tur = 'tahsilatci') $$;
create function public.tahsilat_musterileri() returns table(musteri_id bigint, ad text, gsm text, semt text, adres text, bakiye numeric, soz date, secili boolean, hazir boolean)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not tahsilatci_mi() then raise exception 'Bu liste tahsilatçı içindir'; end if;
  return query select b.musteri_id, b.ad, b.gsm, b.bolge, (select a.metin from adres a where a.musteri_id = b.musteri_id order by a.varsayilan desc nulls last, a.id limit 1),
      case when m.bakiye_goster then b.bakiye end, (select o.tarih from odeme_sozu o where o.musteri_id = b.musteri_id and o.durum = 'acik'), s.musteri_id is not null, coalesce(s.hazir, false)
    from musteri_bakiye_listesi('borclu') b join musteri m on m.id = b.musteri_id
    left join tahsilat_listesi l on l.plasiyer_id = benim_plasiyerim() and l.kapandi is null left join tahsilat_listesi_satir s on s.liste_id = l.id and s.musteri_id = b.musteri_id;
end $$;
create function public.tahsilat_listesi_gonder(p_musteriler bigint[], p_not text default null) returns int language plpgsql security definer set search_path to 'public' as $$
declare v bigint; n int; pl int := benim_plasiyerim();
begin
  if not tahsilatci_mi() then raise exception 'Bu liste tahsilatçı içindir'; end if;
  if coalesce(cardinality(p_musteriler), 0) = 0 then raise exception 'En az bir müşteri işaretleyin'; end if;
  perform pg_advisory_xact_lock(68, pl);
  select id into v from tahsilat_listesi where plasiyer_id = pl and kapandi is null;
  if v is null then insert into tahsilat_listesi (plasiyer_id, notu) values (pl, nullif(trim(p_not), '')) returning id into v;
  else update tahsilat_listesi set gonderildi = now(), notu = coalesce(nullif(trim(p_not), ''), notu) where id = v; end if;
  insert into tahsilat_listesi_satir (liste_id, musteri_id) select v, m.id from musteri m where m.id = any (p_musteriler) on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
-- Merkezin göreceği açık listeler; alinan: liste gönderildikten sonra gelen para
create function public.tahsilat_listeleri() returns table(liste_id bigint, tahsilatci text, gonderildi timestamptz, notu text, musteri_id bigint, ad text, gsm text, semt text, bakiye numeric, hazir boolean, alinan numeric, son_odeme timestamptz)
language sql stable set search_path to 'public' as $$
  select l.id, p.ad, l.gonderildi, l.notu, m.id, trim(coalesce(nullif(m.unvan, ''), concat_ws(' ', m.ad, m.soyad))),
    (select t.numara from musteri_telefon t where t.musteri_id = m.id order by (t.numara ~ '^05') desc, t.ana desc nulls last limit 1),
    (select se.ad from adres a join semt se on se.id = a.semt_id where a.musteri_id = m.id order by a.varsayilan desc nulls last, a.id limit 1),
    musteri_bakiye(m.id), s.hazir, coalesce((select sum(t.tutar) from tahsilat t where t.musteri_id = m.id and t.siparis_id is null and t.durum <> 'silindi' and t.zaman >= s.eklendi), 0),
    greatest((select max(t.zaman) from tahsilat t where t.musteri_id = m.id and t.durum <> 'silindi' and t.yontem <> 'indirim'), (select a.son_odeme from acilis_bakiye a where a.musteri_id = m.id))
  from tahsilat_listesi l join plasiyer p on p.id = l.plasiyer_id join tahsilat_listesi_satir s on s.liste_id = l.id join musteri m on m.id = s.musteri_id
  where l.kapandi is null order by l.gonderildi, 8 nulls last, 6 $$;

do $$ declare f text; begin
  foreach f in array array['plasiyer_mi()','benim_plasiyerim()','yetki_siparis(bigint)','siparis_yolda(bigint)','adres_konum_kaydet(bigint,double precision,double precision)','siparis_tekrar_aradi(bigint,text)',
    'siparis_teslim(bigint,text,numeric,integer,jsonb)','siparis_teslim_parcali(bigint,jsonb,jsonb)','ariza_kapat(bigint,text)','siparis_kaydet(jsonb)','depo_sayim_gonder(jsonb)','numara_sahibi(text)','musteri_ekle(jsonb)',
    'tahsilatci_mi()','tahsilat_musterileri()','tahsilat_listesi_gonder(bigint[],text)','tahsilat_listeleri()'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
