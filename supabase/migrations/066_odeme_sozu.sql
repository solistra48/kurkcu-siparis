-- Borçlunun ödeme sözü: müşteri başına tek açık söz. Ödeme geldikçe kendiliğinden kapanır (hesaplanır, işaretlenmez).
create table public.odeme_sozu (
  id bigint generated always as identity primary key,
  musteri_id bigint not null references public.musteri(id) on delete cascade,
  tarih date not null,
  tutar numeric(12,2) not null check (tutar > 0),
  notu text,
  durum text not null default 'acik' check (durum in ('acik', 'yenilendi', 'silindi')),
  olusturuldu timestamptz not null default now(),
  kaydeden uuid default auth.uid()
);
create unique index odeme_sozu_acik on public.odeme_sozu (musteri_id) where durum = 'acik';
alter table public.odeme_sozu enable row level security;
create policy ofis_okur on public.odeme_sozu for select to authenticated using (exists (select 1 from public.personel p where p.user_id = auth.uid() and p.aktif and p.rol in ('yonetici', 'personel')));
revoke all on public.odeme_sozu from anon, authenticated;
grant select on public.odeme_sozu to authenticated;

-- p_tarih boşsa söz kaldırılır; tutar boşsa borcun tamamı sayılır
create function public.odeme_sozu_yaz(p_musteri bigint, p_tarih date, p_tutar numeric default null, p_not text default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v numeric;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and rol in ('yonetici', 'personel')) then raise exception 'Ödeme sözünü ofis girer'; end if;
  perform 1 from musteri where id = p_musteri for update;
  if not found then raise exception 'Müşteri bulunamadı'; end if;
  if p_tarih is null then update odeme_sozu set durum = 'silindi' where musteri_id = p_musteri and durum = 'acik'; return; end if;
  if p_tarih < bugun() or p_tarih > bugun() + 366 then raise exception 'Söz tarihi bugün ya da sonrası olmalı'; end if;
  v := round(coalesce(p_tutar, musteri_bakiye(p_musteri)), 2);
  if coalesce(v, 0) <= 0 then raise exception 'Söz verilen tutarı yazın'; end if;
  update odeme_sozu set durum = 'yenilendi' where musteri_id = p_musteri and durum = 'acik';
  insert into odeme_sozu (musteri_id, tarih, tutar, notu) values (p_musteri, p_tarih, v, nullif(trim(p_not), ''));
end $$;

-- Açık sözler ve p_gun günü sözünü tutanlar. durum: odedi, gecikti, bugun, ileri
create function public.odeme_sozleri(p_gun date default bugun())
returns table(musteri_id bigint, ad text, gsm text, tarih date, tutar numeric, odenen numeric, bakiye numeric, notu text, kacinci int, durum text)
language sql stable set search_path to 'public' as $$
  with s as (
    select o.*, musteri_bakiye(o.musteri_id) bakiye,
      coalesce((select sum(t.tutar) from tahsilat t where t.musteri_id = o.musteri_id and t.siparis_id is null and t.durum <> 'silindi' and t.zaman >= o.olusturuldu), 0)
      -- siparişin üstünde alınan para borca gider
      + coalesce((select sum(greatest(x.alinan - x.toplam, 0)) from (select sum(t.tutar) alinan, (select coalesce(sum(ss.adet * ss.birim_fiyat), 0) from siparis_satir ss where ss.siparis_id = t.siparis_id) toplam
          from tahsilat t where t.musteri_id = o.musteri_id and t.siparis_id is not null and t.durum <> 'silindi' and t.zaman >= o.olusturuldu group by t.siparis_id) x), 0) odenen
    from odeme_sozu o where o.durum = 'acik'
  ), d as (
    select s.*, case when s.odenen >= s.tutar or coalesce(s.bakiye, 0) <= 0.009 then 'odedi' when s.tarih < p_gun then 'gecikti' when s.tarih = p_gun then 'bugun' else 'ileri' end hal from s
  )
  select d.musteri_id, trim(coalesce(nullif(m.unvan, ''), concat_ws(' ', m.ad, m.soyad))),
    (select t.numara from musteri_telefon t where t.musteri_id = m.id order by (t.numara ~ '^05') desc, t.ana desc nulls last limit 1),
    d.tarih, d.tutar, d.odenen, d.bakiye, d.notu, (select count(*)::int from odeme_sozu o where o.musteri_id = d.musteri_id and o.durum <> 'silindi'), d.hal
  from d join musteri m on m.id = d.musteri_id where d.hal <> 'odedi' or d.tarih = p_gun order by d.tarih, d.tutar desc
$$;
revoke all on function public.odeme_sozu_yaz(bigint, date, numeric, text), public.odeme_sozleri(date) from public, anon;
grant execute on function public.odeme_sozu_yaz(bigint, date, numeric, text), public.odeme_sozleri(date) to authenticated, service_role;

do $$
declare m bigint; r record; b numeric; mm bigint;
begin
  perform set_config('request.jwt.claims', '{"sub":"d622f967-eeb5-447c-960c-12eb494ad609","role":"authenticated"}', true);
  select a.musteri_id into m from acilis_bakiye a where a.tutar > 5000 and musteri_bakiye(a.musteri_id) > 5000 limit 1;
  b := musteri_bakiye(m);
  perform odeme_sozu_yaz(m, bugun(), 1000, 'deneme');
  select * into r from odeme_sozleri() x where x.musteri_id = m; if r.durum <> 'bugun' or r.tutar <> 1000 or r.odenen <> 0 then raise exception 'T1 %', r; end if;
  insert into tahsilat (musteri_id, tutar, yontem) values (m, 400, 'nakit');
  select * into r from odeme_sozleri() x where x.musteri_id = m; if r.durum <> 'bugun' or r.odenen <> 400 then raise exception 'T2 %', r; end if;
  select * into r from odeme_sozleri(bugun() + 1) x where x.musteri_id = m; if r.durum <> 'gecikti' then raise exception 'T3 %', r; end if;
  insert into tahsilat (musteri_id, tutar, yontem) values (m, 600, 'nakit');
  select * into r from odeme_sozleri() x where x.musteri_id = m; if r.durum <> 'odedi' then raise exception 'T4 %', r; end if;
  if exists (select 1 from odeme_sozleri(bugun() + 1) x where x.musteri_id = m) then raise exception 'T5 ödenen söz ertesi gün görünüyor'; end if;
  perform odeme_sozu_yaz(m, bugun() + 3);
  select * into r from odeme_sozleri() x where x.musteri_id = m; if r.durum <> 'ileri' or r.tutar <> b - 1000 or r.kacinci <> 2 then raise exception 'T6 %', r; end if;
  perform odeme_sozu_yaz(m, null); if exists (select 1 from odeme_sozleri() x where x.musteri_id = m) then raise exception 'T7'; end if;
  begin perform odeme_sozu_yaz(m, bugun() - 1, 5); raise exception 'T8'; exception when others then if sqlerrm = 'T8' then raise; end if; end;
  perform set_config('request.jwt.claims', '{"sub":"4dfc4736-4712-49ff-9981-2ba2a0531b81","role":"authenticated"}', true);
  begin perform odeme_sozu_yaz(m, bugun(), 5); raise exception 'T9'; exception when others then if sqlerrm = 'T9' then raise; end if; end;
  raise exception 'GERI_AL';
exception when others then
  if sqlerrm <> 'GERI_AL' then raise; end if;
end $$;
