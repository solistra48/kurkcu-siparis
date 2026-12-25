-- Akşam boşaltılan depo (örn. Çarşı): sayım girilmez, kalan ürünler tek düğmeyle Merkez'e transfer edilir
alter table public.depo add column if not exists aksam_bosaltilir boolean not null default false;
update public.depo set aksam_bosaltilir = true where ad = 'ÇARŞI';

-- p_uygula=false: ne çekileceğini gösterir (önizleme). p_uygula=true: Merkez'e transfer eder. İkisi de o anki mevcudu hesaplar.
create or replace function public.depo_bosalt(p_depo integer, p_uygula boolean default false)
returns table(urun_id integer, urun text, durum text, miktar integer)
language plpgsql security definer set search_path to 'public' as $fn$
declare v_merkez int := 1; v_gun date := bugun(); v_grup uuid; r record;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and rol in ('yonetici', 'personel')) then raise exception 'Bu işlemi merkez yapar'; end if;
  if p_depo = v_merkez or not exists (select 1 from depo where id = p_depo and aktif and not ana_depo and not sayim_disi) then raise exception 'Yalnız plasiyer deposu Merkez''e boşaltılır'; end if;
  drop table if exists _bosalt;
  create temp table _bosalt on commit drop as
    select s.urun_id, u.ad urun, 'dolu'::text durum, s.kalan::int miktar  -- dolu: tüp (arızalı dahil), damacana ve diğer ürünler
      from depo_stok_raporu(v_gun, p_depo) s join urun u on u.id = s.urun_id where s.kalan > 0
    union all
    select d.urun_id, u.ad, 'bos', d.beklenen_bos  -- boş: tüp ve damacana boşu
      from depo_durum(v_gun, p_depo) d join urun u on u.id = d.urun_id where d.beklenen_bos > 0;
  if p_uygula then
    if not exists (select 1 from _bosalt) then raise exception '% deposunda çekilecek ürün yok.', (select ad from depo where id = p_depo); end if;
    perform pg_advisory_xact_lock(54, least(p_depo, v_merkez)); perform pg_advisory_xact_lock(54, greatest(p_depo, v_merkez));
    v_grup := gen_random_uuid();
    for r in select * from _bosalt loop
      insert into stok_hareket (gun, depo_id, urun_id, durum, miktar, tur, grup, karsi_depo_id, aciklama) values
        (v_gun, p_depo, r.urun_id, r.durum, -r.miktar, 'transfer', v_grup, v_merkez, 'Akşam deposu Merkeze boşaltıldı'),
        (v_gun, v_merkez, r.urun_id, r.durum, r.miktar, 'transfer', v_grup, p_depo, 'Akşam deposu Merkeze boşaltıldı');
    end loop;
  end if;
  return query select b.urun_id, b.urun, b.durum, b.miktar from _bosalt b order by b.durum, b.urun;
end $fn$;
revoke execute on function public.depo_bosalt(integer, boolean) from public, anon;
grant execute on function public.depo_bosalt(integer, boolean) to authenticated;
