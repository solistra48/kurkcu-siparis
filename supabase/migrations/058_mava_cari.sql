-- MAVA cari hareketleri: yönetici Excel dosyasını sayfadan yükler. Parça parça gelir, toplamlar tutarsa tek adımda geçerli olur;
-- yeniden yüklenince öncekinin yerine geçer. 'aktarim_' adlı tablo gece yedeğine girmez (kaynağı Excel dosyasıdır). Bakiye acilis_bakiye üzerinden bütün listelere yansır, ekstrede hareketler tek tek görünür.
create table if not exists public.mava_yukleme (
  id int generated always as identity primary key, dosya text, durum text not null default 'yukleniyor' check (durum in ('yukleniyor', 'aktif', 'eski')),
  satir int, musteri int, son_tarih date, baslayan uuid default auth.uid(), zaman timestamptz not null default now()
);
create unique index if not exists mava_yukleme_tek_aktif on public.mava_yukleme ((true)) where durum = 'aktif';
create table if not exists public.aktarim_mava_hareket (
  yukleme int not null references public.mava_yukleme(id), musteri_id bigint not null references public.musteri(id) on delete cascade, sira int not null,
  tarih timestamp not null, tahsilat boolean not null, fis text, aciklama text, tutar numeric(12,2) not null,
  primary key (musteri_id, yukleme, sira)
);
create index if not exists aktarim_mava_hareket_yukleme on public.aktarim_mava_hareket (yukleme);
alter table public.mava_yukleme enable row level security;
alter table public.aktarim_mava_hareket enable row level security;
create policy personel_okur on public.mava_yukleme for select to authenticated using (personel_mi());
create policy personel_okur on public.aktarim_mava_hareket for select to authenticated using ((select personel_mi()));
revoke all on public.mava_yukleme, public.aktarim_mava_hareket from anon, authenticated;
grant select on public.mava_yukleme, public.aktarim_mava_hareket to authenticated;
alter table public.acilis_bakiye add column if not exists son_odeme timestamptz, add column if not exists son_satis timestamptz;

create or replace function public.mava_yukle_basla(p_dosya text) returns int language plpgsql security definer set search_path to 'public' as $function$
declare v int;
begin
  if not yonetici_mi() then raise exception 'Bu işlemi yönetici yapar'; end if;
  insert into mava_yukleme (dosya) values (left(p_dosya, 200)) returning id into v; return v;
end $function$;

-- p_satirlar: [[kod, sıra, tarih, tahsilat(0/1), fiş, açıklama, tutar], …]; dönen: programda bulunamayan kodlar
create or replace function public.mava_yukle_parca(p_yukleme int, p_satirlar jsonb) returns text[] language plpgsql security definer set search_path to 'public' as $function$
declare v text[];
begin
  if not yonetici_mi() then raise exception 'Bu işlemi yönetici yapar'; end if;
  if not exists (select 1 from mava_yukleme where id = p_yukleme and durum = 'yukleniyor') then raise exception 'Yükleme bulunamadı, baştan başlayın'; end if;
  select array_agg(distinct e->>0) into v from jsonb_array_elements(p_satirlar) e where not exists (select 1 from musteri m where m.mava_kodu = e->>0);
  if v is not null then return v; end if;
  insert into aktarim_mava_hareket (yukleme, musteri_id, sira, tarih, tahsilat, fis, aciklama, tutar)
  select p_yukleme, m.id, (e->>1)::int, (e->>2)::timestamp, (e->>3) = '1', nullif(e->>4, ''), nullif(e->>5, ''), (e->>6)::numeric
  from jsonb_array_elements(p_satirlar) e join musteri m on m.mava_kodu = e->>0
  on conflict do nothing; -- aynı parça yeniden denenirse
  return '{}';
end $function$;

-- p_bakiye: {"kod": bakiye, …} MAVA'nın yazdığı son bakiyeler
create or replace function public.mava_yukle_bitir(p_yukleme int, p_satir int, p_bakiye jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare n int; v_fark text; r jsonb; v_son date;
begin
  if not yonetici_mi() then raise exception 'Bu işlemi yönetici yapar'; end if;
  perform 1 from mava_yukleme where id = p_yukleme and durum = 'yukleniyor' for update;
  if not found then raise exception 'Yükleme bulunamadı, baştan başlayın'; end if;
  create temp table mava_ozet on commit drop as
    select musteri_id, count(*) adet, sum(case when tahsilat then -tutar else tutar end) bakiye, max(tarih) filter (where tahsilat) son_odeme, max(tarih) filter (where not tahsilat) son_satis, max(tarih) son
    from aktarim_mava_hareket where yukleme = p_yukleme group by 1;
  select coalesce(sum(adet), 0), max(son)::date into n, v_son from mava_ozet;
  if n <> p_satir then raise exception 'Eksik satır var: dosyada %, yüklenen %', p_satir, n; end if;
  select string_agg(kod, ', ') into v_fark from (
    select coalesce(m.mava_kodu, b.key) kod from mava_ozet o join musteri m on m.id = o.musteri_id full join jsonb_each_text(p_bakiye) b on b.key = m.mava_kodu
    where abs(coalesce(o.bakiye, 0) - coalesce(b.value::numeric, 0)) > 0.009 limit 10) x;
  if v_fark is not null then raise exception 'Bakiyesi MAVA ile tutmayan müşteri var: %', v_fark; end if;
  update mava_yukleme set durum = 'eski' where durum = 'aktif';
  update mava_yukleme set durum = 'aktif', satir = n, musteri = (select count(*) from mava_ozet), son_tarih = v_son where id = p_yukleme;
  delete from acilis_bakiye where kaynak = 'MAVA';
  insert into acilis_bakiye (musteri_id, tutar, tarih, kaynak, yuklendi, son_odeme, son_satis)
  select musteri_id, bakiye, v_son, 'MAVA', now(), son_odeme at time zone 'Europe/Istanbul', son_satis at time zone 'Europe/Istanbul' from mava_ozet
  on conflict (musteri_id) do update set tutar = excluded.tutar, tarih = excluded.tarih, kaynak = 'MAVA', yuklendi = now(), son_odeme = excluded.son_odeme, son_satis = excluded.son_satis;
  select jsonb_build_object('satir', n, 'musteri', count(*), 'borclu', count(*) filter (where bakiye > 0.009), 'borc', coalesce(sum(bakiye) filter (where bakiye > 0.009), 0),
    'alacakli', count(*) filter (where bakiye < -0.009), 'alacak', coalesce(-sum(bakiye) filter (where bakiye < -0.009), 0)) into r from mava_ozet;
  return r;
end $function$;

-- Geçerli olmayan yüklemelerin satırları parça parça silinir
create or replace function public.mava_yukle_temizle() returns int language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  if not yonetici_mi() then raise exception 'Bu işlemi yönetici yapar'; end if;
  delete from aktarim_mava_hareket where ctid = any (array(select h.ctid from aktarim_mava_hareket h join mava_yukleme y on y.id = h.yukleme where y.durum = 'eski' or (y.durum = 'yukleniyor' and y.zaman < now() - interval '1 hour') limit 20000));
  get diagnostics n = row_count; return n;
end $function$;
revoke execute on function public.mava_yukle_basla(text), public.mava_yukle_parca(int, jsonb), public.mava_yukle_bitir(int, int, jsonb), public.mava_yukle_temizle() from public, anon;
grant execute on function public.mava_yukle_basla(text), public.mava_yukle_parca(int, jsonb), public.mava_yukle_bitir(int, int, jsonb), public.mava_yukle_temizle() to authenticated;

-- Ekstre: en yeni üstte, yürüyen bakiye bütün hareketlerden hesaplanır, en son p_adet satır döner
create or replace function public.musteri_ekstre_ayrinti(p_musteri bigint, p_adet int default 300) returns jsonb language sql stable set search_path to 'public' as $function$
  with h as (
    select a.tarih::timestamp tarih, 0 kaynak, 0::bigint sira, 'Devir' islem, null fis, a.kaynak || ' açılış bakiyesi' aciklama, null notu, null kisi, null odeme, null banka, a.tutar, null::jsonb satirlar
    from acilis_bakiye a where a.musteri_id = p_musteri and a.tutar <> 0 and not exists (select 1 from aktarim_mava_hareket x join mava_yukleme y on y.id = x.yukleme and y.durum = 'aktif' where x.musteri_id = p_musteri)
    union all
    select x.tarih, 1, x.sira, case when x.tahsilat then 'Tahsilat' else 'Sipariş' end, x.fis, x.aciklama, null, null, null, null, case when x.tahsilat then -x.tutar else x.tutar end, null
    from aktarim_mava_hareket x join mava_yukleme y on y.id = x.yukleme and y.durum = 'aktif' where x.musteri_id = p_musteri
    union all
    select s.olusturuldu at time zone 'Europe/Istanbul', 2, s.id * 2, 'Sipariş', s.fis_no::text, null, s.notlar, case when s.durum = 'teslim' then p.ad end, null, null, k.tutar, k.satirlar
    from siparis s left join plasiyer p on p.id = s.plasiyer_id
    cross join lateral (select coalesce(sum(ss.adet * ss.birim_fiyat), 0) tutar, jsonb_agg(jsonb_build_object('kod', u.kod, 'ad', u.ad, 'adet', ss.adet, 'fiyat', ss.birim_fiyat) order by ss.id) satirlar from siparis_satir ss join urun u on u.id = ss.urun_id where ss.siparis_id = s.id) k
    where s.musteri_id = p_musteri and s.durum <> 'iptal' and s.tip = 'siparis'
    union all
    select t.zaman at time zone 'Europe/Istanbul', 2, coalesce(t.siparis_id * 2 + 1, 9000000000000000 + t.id), 'Tahsilat', coalesce(s.fis_no::text, t.makbuz_no), t.aciklama, null, p.ad, t.yontem, po.ad, -t.tutar, null
    from tahsilat t left join pos po on po.id = t.pos_id left join plasiyer p on p.id = t.plasiyer_id left join siparis s on s.id = t.siparis_id
    where t.musteri_id = p_musteri and t.durum <> 'silindi'
  ), b as (
    select h.*, row_number() over w no, sum(tutar) over (order by tarih::date, kaynak, case when kaynak = 2 then tarih end, sira rows unbounded preceding) bakiye, count(*) over () toplam
    from h window w as (order by tarih::date, kaynak, case when kaynak = 2 then tarih end, sira)
  )
  select case when bakiye_gizli(p_musteri) then null else jsonb_build_object('toplam', coalesce((select max(toplam) from b), 0), 'satirlar', coalesce((
    select jsonb_agg(jsonb_build_object('no', no, 'tarih', tarih, 'mava', kaynak = 1, 'islem', islem, 'fis', fis, 'aciklama', aciklama, 'not', notu, 'kisi', kisi, 'odeme', odeme, 'banka', banka,
      'borc', greatest(tutar, 0), 'alacak', greatest(-tutar, 0), 'bakiye', bakiye, 'satirlar', satirlar) order by no desc) from b where no > toplam - p_adet), '[]')) end
$function$;
revoke execute on function public.musteri_ekstre_ayrinti(bigint, int) from public, anon;
grant execute on function public.musteri_ekstre_ayrinti(bigint, int) to authenticated;

do $do$
declare d text := pg_get_functiondef('public.musteri_bakiye_listesi(text,integer)'::regprocedure); e text;
begin
  e := replace(d, 'bakiye, o.son son_odeme, b.son son_satis', 'bakiye, greatest(o.son, a.son_odeme) son_odeme, greatest(b.son, a.son_satis) son_satis');
  if e = d then raise exception 'musteri_bakiye_listesi: beklenen metin yok'; end if;
  execute e;
end $do$;
