-- Sipariş Yönetimi'nde cari siparişin ödenip ödenmediği. Etikete basıp girilen tahsilat o siparişe bağlanır (siparis_id değil: o "teslimde alındı" demektir, kasayı ve teslim geri almayı etkiler).
alter table public.tahsilat add column if not exists kapatilan_siparis_id bigint;
-- Yabancı anahtar bilerek yok: siparis ile ikinci bağ, siparis içinden tahsilat(...) sorgularını (Z Raporu) belirsiz yapar
create index if not exists tahsilat_kapatilan on public.tahsilat (kapatilan_siparis_id) where kapatilan_siparis_id is not null;

-- Cari siparişlerin açık kalanı. Siparişe bağlı ödeme önce onu kapatır; bağsız para devirden başlayıp en eski borçtan düşülür (ekstredeki gibi).
-- Cari sipariş: cari teslim edilen ya da teslimde parası eksik alınan. Dönmeyen sipariş cari değildir.
create or replace function public.cari_siparis_durumu(p_siparisler bigint[]) returns table(siparis_id bigint, tutar numeric, kalan numeric)
language sql stable set search_path to 'public' as $$
  with mus as (select distinct musteri_id from siparis where id = any(p_siparisler)),
  sip as (
    select s.id, s.musteri_id, s.olusturuldu, s.odeme_durumu, coalesce((select sum(x.adet * x.birim_fiyat) from siparis_satir x where x.siparis_id = s.id), 0) tutar
    from siparis s join mus using (musteri_id) where s.durum = 'teslim' and s.tip <> 'ariza'
  ), tah as (
    select t.musteri_id, t.tutar, t.siparis_id teslimde, coalesce(t.kapatilan_siparis_id, t.siparis_id) hedef from tahsilat t join mus using (musteri_id) where t.durum <> 'silindi'
  ), bagli as (
    select s.*, coalesce((select sum(t.tutar) from tah t where t.hedef = s.id), 0) odenen, coalesce((select sum(t.tutar) from tah t where t.teslimde = s.id), 0) teslimde from sip s
  ), acik as (select b.*, greatest(b.tutar - b.odenen, 0) borc from bagli b),
  devir as (select a.musteri_id, sum(a.tutar) tutar from acilis_bakiye a join mus using (musteri_id) group by 1),
  havuz as (
    select m.musteri_id, coalesce((select sum(t.tutar) from tah t where t.musteri_id = m.musteri_id and (t.hedef is null or not exists (select 1 from sip s where s.id = t.hedef))), 0)
      + coalesce((select sum(greatest(b.odenen - b.tutar, 0)) from bagli b where b.musteri_id = m.musteri_id), 0) - coalesce((select d.tutar from devir d where d.musteri_id = m.musteri_id), 0) para
    from mus m
  ), sira as (select a.*, coalesce(sum(a.borc) over (partition by a.musteri_id order by a.olusturuldu, a.id rows between unbounded preceding and 1 preceding), 0) once from acik a)
  select r.id, r.tutar, round(r.borc - least(r.borc, greatest(h.para - r.once, 0)), 2)
  from sira r join havuz h using (musteri_id)
  where r.id = any(p_siparisler) and r.tutar > 0 and (r.odeme_durumu = 'cari' or r.teslimde < r.tutar - 0.009)
$$;
revoke all on function public.cari_siparis_durumu(bigint[]) from public, anon;
grant execute on function public.cari_siparis_durumu(bigint[]) to authenticated, service_role;
