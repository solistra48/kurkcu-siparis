-- 016 · Dolu / boş / arızalı tüp takibi, depo hareketleri ve gün sonu sayımı
-- (Plasiyer Hesap / Depo Yönetim / Depo İzleme uygulamalarının yerini alır)

-- Ürün: boşu dönen ürünler (tüp, damacana) sayıma girer ve teslimde boş sorulur
alter table urun add column if not exists bos_doner boolean not null default false;
update urun set bos_doner = true
 where grup_id in (select id from urun_grubu where ad in ('Milangaz Tüpler','Bozdoğan Madran Su'));

-- Teslimde plasiyerin işaretledikleri (adet = bos_alinan + depozitli + emanet + arizali)
alter table siparis_satir
  add column if not exists bos_alinan numeric not null default 0,
  add column if not exists depozitli numeric not null default 0,
  add column if not exists emanet numeric not null default 0,
  add column if not exists arizali numeric not null default 0;

create or replace function bugun() returns date language sql stable
  set search_path = public as $$ select (now() at time zone 'Europe/Istanbul')::date $$;

create table if not exists stok_hareket (
  id bigint generated always as identity primary key,
  gun date not null default bugun(),
  zaman timestamptz not null default now(),
  depo_id int not null references depo(id),
  urun_id int not null references urun(id),
  durum text not null check (durum in ('dolu','bos','arizali')),
  miktar int not null check (miktar <> 0),
  tur text not null check (tur in ('teslim','transfer','alim','tedarikci_iade','emanet_iade','duzeltme')),
  grup uuid not null default gen_random_uuid(),       -- aynı işlemin satırları
  karsi_depo_id int references depo(id),
  siparis_id bigint references siparis(id) on delete cascade,
  musteri_id bigint references musteri(id),
  aciklama text,
  kaydeden uuid default auth.uid()
);
create index if not exists stok_hareket_depo_gun on stok_hareket (depo_id, gun);
create index if not exists stok_hareket_siparis on stok_hareket (siparis_id);
create index if not exists stok_hareket_musteri on stok_hareket (musteri_id) where musteri_id is not null;

create table if not exists depo_sayim (
  gun date not null,
  depo_id int not null references depo(id),
  urun_id int not null references urun(id),
  dolu int not null default 0 check (dolu >= 0),
  bos int not null default 0 check (bos >= 0),
  arizali int not null default 0 check (arizali >= 0),
  primary key (gun, depo_id, urun_id)
);
create table if not exists depo_sayim_gonderim (
  gun date not null,
  depo_id int not null references depo(id),
  islem_notu text,
  gonderen uuid default auth.uid(),
  zaman timestamptz not null default now(),
  revizyon int not null default 1,
  primary key (gun, depo_id)
);

alter table stok_hareket enable row level security;
alter table depo_sayim enable row level security;
alter table depo_sayim_gonderim enable row level security;
create policy personel_erisim on stok_hareket for all using (personel_mi()) with check (personel_mi());
create policy personel_erisim on depo_sayim for all using (personel_mi()) with check (personel_mi());
create policy personel_erisim on depo_sayim_gonderim for all using (personel_mi()) with check (personel_mi());

-- Siparişin düştüğü depo: siparişte yazan, yoksa plasiyerin deposu, yoksa ANA DEPO
create or replace function siparis_deposu(p_siparis bigint) returns int language sql stable
  set search_path = public as $$
  select coalesce(s.depo_id,
                  (select d.id from depo d where d.plasiyer_id = s.plasiyer_id order by d.id limit 1),
                  (select d.id from depo d where d.tur = 'ana' order by d.id limit 1))
  from siparis s where s.id = p_siparis $$;

-- Teslim: ödeme + tüp hareketleri. p_satirlar: [{satir_id, bos, depozitli, emanet, arizali}]
-- Verilmeyen satırlarda bütün adet "boş alındı" sayılır.
drop function if exists siparis_teslim(bigint, text, numeric, integer);
create or replace function siparis_teslim(p_siparis bigint, p_yontem text, p_tutar numeric default null,
                                          p_pos integer default null, p_satirlar jsonb default null)
returns void language plpgsql set search_path = public as $$
declare s record; v_tutar numeric; r record; v_depo int; v_grup uuid := gen_random_uuid();
        b numeric; dz numeric; em numeric; ar numeric; j jsonb;
begin
  select si.*, m.cari_verilir into s from siparis si join musteri m on m.id = si.musteri_id where si.id = p_siparis for update of si;
  if not found then raise exception 'Sipariş bulunamadı'; end if;
  if s.durum = 'iptal' then raise exception 'İptal edilmiş sipariş teslim edilemez'; end if;
  if s.durum = 'teslim' then raise exception 'Sipariş zaten teslim edilmiş'; end if;
  if p_yontem not in ('nakit','kart','havale','cari','odendi') then raise exception 'Geçersiz ödeme şekli'; end if;
  if p_yontem = 'cari' and not s.cari_verilir then raise exception 'Bu müşteriye veresiye (cari) verilmez, ödeme alınmalı'; end if;
  if p_yontem = 'kart' and p_pos is null then raise exception 'Kart ödemesinde POS seçilmeli'; end if;
  select coalesce(sum(adet * birim_fiyat), 0) into v_tutar from siparis_satir where siparis_id = p_siparis;

  update siparis set durum = 'teslim', teslim_zamani = coalesce(teslim_zamani, now()),
    odeme_durumu = case when p_yontem = 'cari' then 'cari' else 'tahsil_edildi' end,
    odeme_yontemi = case when p_yontem in ('nakit','kart','havale') then p_yontem else odeme_yontemi end,
    pos_id = case when p_yontem = 'kart' then p_pos else pos_id end
  where id = p_siparis;

  if p_yontem in ('nakit','kart','havale') and coalesce(p_tutar, v_tutar) > 0 then
    insert into tahsilat (musteri_id, siparis_id, tutar, yontem, pos_id, plasiyer_id, aciklama)
    values (s.musteri_id, p_siparis, coalesce(p_tutar, v_tutar), p_yontem, case when p_yontem = 'kart' then p_pos end, s.plasiyer_id,
            'Teslimde tahsil · fiş ' || s.fis_no);
  end if;

  v_depo := siparis_deposu(p_siparis);
  for r in select ss.* from siparis_satir ss join urun u on u.id = ss.urun_id
           where ss.siparis_id = p_siparis and u.bos_doner loop
    j := (select e from jsonb_array_elements(coalesce(p_satirlar, '[]')) e where (e->>'satir_id')::bigint = r.id);
    if j is null then b := r.adet; dz := 0; em := 0; ar := 0;
    else b := coalesce((j->>'bos')::numeric, 0); dz := coalesce((j->>'depozitli')::numeric, 0);
         em := coalesce((j->>'emanet')::numeric, 0); ar := coalesce((j->>'arizali')::numeric, 0);
    end if;
    if least(b, dz, em, ar) < 0 or b + dz + em + ar <> r.adet then
      raise exception 'Boş + depozitli + emanet + arızalı toplamı sipariş adedine (%) eşit olmalı', r.adet;
    end if;
    update siparis_satir set bos_alinan = b, depozitli = dz, emanet = em, arizali = ar where id = r.id;
    insert into stok_hareket (depo_id, urun_id, durum, miktar, tur, grup, siparis_id, musteri_id, aciklama)
    select v_depo, r.urun_id, x.d, x.m::int, 'teslim', v_grup, p_siparis, s.musteri_id, 'Fiş ' || s.fis_no
    from (values ('dolu', -r.adet), ('bos', b), ('arizali', ar)) x(d, m) where x.m <> 0;
  end loop;
end $$;

-- Teslim geri alınır ya da teslim edilen sipariş iptal edilirse tüp hareketleri de silinir
create or replace function siparis_teslim_bozuldu() returns trigger language plpgsql set search_path = public as $$
begin
  delete from stok_hareket where siparis_id = new.id and tur = 'teslim';
  update siparis_satir set bos_alinan = 0, depozitli = 0, emanet = 0, arizali = 0 where siparis_id = new.id;
  return new;
end $$;
drop trigger if exists siparis_teslim_bozuldu on siparis;
create trigger siparis_teslim_bozuldu after update of durum on siparis
  for each row when (old.durum = 'teslim' and new.durum <> 'teslim') execute function siparis_teslim_bozuldu();

-- Elle hareket: {tur, depo_id, karsi_depo_id?, musteri_id?, gun?, aciklama?, satirlar:[{urun_id, durum, miktar}]}
-- transfer: depo_id'den çıkar, karsi_depo_id'ye girer. alim / emanet_iade: girer. tedarikci_iade: çıkar.
-- duzeltme: miktar işaretiyle (+/-) uygulanır.
create or replace function depo_hareket_ekle(p jsonb) returns uuid language plpgsql set search_path = public as $$
declare v_tur text := p->>'tur'; v_depo int := (p->>'depo_id')::int; v_karsi int := nullif(p->>'karsi_depo_id','')::int;
        v_gun date := coalesce(nullif(p->>'gun','')::date, bugun()); v_grup uuid := gen_random_uuid();
        e jsonb; v_m int; v_d text;
begin
  if v_tur not in ('transfer','alim','tedarikci_iade','emanet_iade','duzeltme') then raise exception 'Geçersiz işlem türü'; end if;
  if v_depo is null then raise exception 'Depo seçilmeli'; end if;
  if v_tur = 'transfer' and (v_karsi is null or v_karsi = v_depo) then raise exception 'Transferde farklı bir hedef depo seçilmeli'; end if;
  if v_tur = 'emanet_iade' and nullif(p->>'musteri_id','') is null then raise exception 'Emanet iadesinde müşteri seçilmeli'; end if;
  if v_gun > bugun() or v_gun < bugun() - 6 then raise exception 'Yalnız bugün ve önceki 6 gün için işlem girilebilir'; end if;
  if jsonb_array_length(coalesce(p->'satirlar','[]')) = 0 then raise exception 'En az bir ürün girin'; end if;
  for e in select * from jsonb_array_elements(p->'satirlar') loop
    v_m := (e->>'miktar')::int; v_d := e->>'durum';
    if v_m is null or v_m = 0 then continue; end if;
    if v_tur <> 'duzeltme' and v_m < 0 then raise exception 'Adetler pozitif olmalı'; end if;
    if v_tur = 'emanet_iade' then v_d := 'bos'; end if;
    insert into stok_hareket (gun, depo_id, urun_id, durum, miktar, tur, grup, karsi_depo_id, musteri_id, aciklama)
    values (v_gun, v_depo, (e->>'urun_id')::int, v_d,
            case when v_tur in ('transfer','tedarikci_iade') then -v_m else v_m end,
            v_tur, v_grup, v_karsi, nullif(p->>'musteri_id','')::bigint, p->>'aciklama');
    if v_tur = 'transfer' then
      insert into stok_hareket (gun, depo_id, urun_id, durum, miktar, tur, grup, karsi_depo_id, aciklama)
      values (v_gun, v_karsi, (e->>'urun_id')::int, v_d, v_m, v_tur, v_grup, v_depo, p->>'aciklama');
    end if;
  end loop;
  return v_grup;
end $$;

-- Gün sonu sayımı gönder: {gun, depo_id, islem_notu?, satirlar:[{urun_id, dolu, bos, arizali}]}
create or replace function depo_sayim_gonder(p jsonb) returns void language plpgsql set search_path = public as $$
declare v_gun date := coalesce(nullif(p->>'gun','')::date, bugun()); v_depo int := (p->>'depo_id')::int;
begin
  if v_gun > bugun() or v_gun < bugun() - 6 then raise exception 'Yalnız bugün ve önceki 6 gün için sayım girilebilir'; end if;
  if jsonb_array_length(coalesce(p->'satirlar','[]')) = 0 then raise exception 'En az bir ürün sayın'; end if;
  delete from depo_sayim where gun = v_gun and depo_id = v_depo;
  insert into depo_sayim (gun, depo_id, urun_id, dolu, bos, arizali)
  select v_gun, v_depo, (e->>'urun_id')::int, coalesce((e->>'dolu')::int,0), coalesce((e->>'bos')::int,0), coalesce((e->>'arizali')::int,0)
  from jsonb_array_elements(p->'satirlar') e;
  insert into depo_sayim_gonderim (gun, depo_id, islem_notu) values (v_gun, v_depo, nullif(p->>'islem_notu',''))
  on conflict (gun, depo_id) do update set islem_notu = excluded.islem_notu, gonderen = auth.uid(), zaman = now(),
    revizyon = depo_sayim_gonderim.revizyon + 1;
end $$;

-- Depo durumu: bir önceki sayım (devir) + o günden bu yana hareketler = beklenen; bugünkü sayımla fark
create or replace function depo_durum(p_gun date, p_depo int default null)
returns table (depo_id int, urun_id int, devir_gun date,
               devir_dolu int, devir_bos int, devir_arizali int,
               teslim_dolu int, teslim_bos int, teslim_arizali int,
               diger_dolu int, diger_bos int, diger_arizali int,
               beklenen_dolu int, beklenen_bos int, beklenen_arizali int,
               sayilan_dolu int, sayilan_bos int, sayilan_arizali int)
language sql stable set search_path = public as $$
  with cift as (
    select d.id depo_id, u.id urun_id from depo d cross join urun u
    where u.bos_doner and (p_depo is null or d.id = p_depo)
  ), devir as (
    select c.*, (select max(s.gun) from depo_sayim s where s.depo_id = c.depo_id and s.urun_id = c.urun_id and s.gun < p_gun) g
    from cift c
  ), h as (
    select dv.depo_id, dv.urun_id,
      sum(case when x.tur = 'teslim' and x.durum = 'dolu' then x.miktar else 0 end) td,
      sum(case when x.tur = 'teslim' and x.durum = 'bos' then x.miktar else 0 end) tb,
      sum(case when x.tur = 'teslim' and x.durum = 'arizali' then x.miktar else 0 end) ta,
      sum(case when x.tur <> 'teslim' and x.durum = 'dolu' then x.miktar else 0 end) dd,
      sum(case when x.tur <> 'teslim' and x.durum = 'bos' then x.miktar else 0 end) db,
      sum(case when x.tur <> 'teslim' and x.durum = 'arizali' then x.miktar else 0 end) da
    from devir dv join stok_hareket x on x.depo_id = dv.depo_id and x.urun_id = dv.urun_id
      and x.gun <= p_gun and (dv.g is null or x.gun > dv.g)
    group by 1, 2
  )
  select dv.depo_id, dv.urun_id, dv.g,
    coalesce(ds.dolu,0), coalesce(ds.bos,0), coalesce(ds.arizali,0),
    coalesce(h.td,0)::int, coalesce(h.tb,0)::int, coalesce(h.ta,0)::int,
    coalesce(h.dd,0)::int, coalesce(h.db,0)::int, coalesce(h.da,0)::int,
    (coalesce(ds.dolu,0) + coalesce(h.td,0) + coalesce(h.dd,0))::int,
    (coalesce(ds.bos,0) + coalesce(h.tb,0) + coalesce(h.db,0))::int,
    (coalesce(ds.arizali,0) + coalesce(h.ta,0) + coalesce(h.da,0))::int,
    bs.dolu, bs.bos, bs.arizali
  from devir dv
  left join depo_sayim ds on ds.depo_id = dv.depo_id and ds.urun_id = dv.urun_id and ds.gun = dv.g
  left join h on h.depo_id = dv.depo_id and h.urun_id = dv.urun_id
  left join depo_sayim bs on bs.depo_id = dv.depo_id and bs.urun_id = dv.urun_id and bs.gun = p_gun
  where dv.g is not null or h.depo_id is not null or bs.depo_id is not null
$$;

-- Müşteride emanet kalan tüpler
create or replace view musteri_emanet with (security_invoker = on) as
select m.id musteri_id, m.ad, m.soyad, ss.urun_id, u.ad urun,
  sum(ss.emanet)::int - coalesce((select sum(x.miktar) from stok_hareket x
     where x.musteri_id = m.id and x.urun_id = ss.urun_id and x.tur = 'emanet_iade'), 0)::int as emanette
from siparis_satir ss join siparis s on s.id = ss.siparis_id and s.durum = 'teslim'
join musteri m on m.id = s.musteri_id join urun u on u.id = ss.urun_id
where ss.emanet > 0
group by m.id, m.ad, m.soyad, ss.urun_id, u.ad;

-- Bir depo-gün için hareket dökümü
create or replace view stok_hareket_detay with (security_invoker = on) as
select x.*, u.ad urun, d.ad depo, k.ad karsi_depo, s.fis_no,
  nullif(trim(coalesce(m.ad,'') || ' ' || coalesce(m.soyad,'')), '') musteri
from stok_hareket x join urun u on u.id = x.urun_id join depo d on d.id = x.depo_id
left join depo k on k.id = x.karsi_depo_id left join siparis s on s.id = x.siparis_id
left join musteri m on m.id = x.musteri_id;
