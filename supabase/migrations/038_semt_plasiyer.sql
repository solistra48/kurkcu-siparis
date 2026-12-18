-- Semtin siparişlerini kimin götüreceği doğrudan semtte tutulur (MAVA: Semt Kullanıcı Tanımlama).
-- Başlangıçta bugünkü bölge eşleşmesi aynen taşınır. Bölge bundan sonra yalnızca raporlarda kullanılır.
alter table public.semt add column if not exists plasiyer_id integer references public.plasiyer(id);
comment on column public.semt.plasiyer_id is 'Bu semtin siparişi varsayılan olarak bu plasiyere yazılır';
update public.semt s set plasiyer_id = (
  select p.id from public.plasiyer p where p.bolge_id = s.bolge_id and p.aktif and p.tur <> 'tahsilatci' order by p.id limit 1)
where s.plasiyer_id is null and s.bolge_id is not null;
