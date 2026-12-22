-- Üstünde bekleyen sipariş olan plasiyerin hesabı kapatılmaz. O günün sonuna kadar alınmış (ileri tarihliyse o güne kadar zamanı
-- gelmiş) ve hâlâ teslim edilmemiş siparişi varsa Günlük Kasa'daki "Hesabı kapat" ve toplu hesap kaydı durur.
-- Hesabı düzeltmek (güncelleme) serbest: kapatılmış hesap sonradan değişebilsin.
create or replace function public.hesap_bekleyen_kontrol() returns trigger language plpgsql set search_path = public as $$
declare n int; fisler text;
begin
  select count(*), string_agg(fis_no::text, ', ' order by fis_no) into n, fisler
  from (select s.fis_no from siparis s
        where s.plasiyer_id = new.plasiyer_id and s.durum = 'yeni'
          and s.olusturuldu < ((new.gun + 1)::timestamp at time zone 'Europe/Istanbul')
          and (s.ileri_tarih is null or s.ileri_tarih < ((new.gun + 1)::timestamp at time zone 'Europe/Istanbul'))
        order by s.fis_no limit 10) x;
  if n > 0 then
    raise exception 'Plasiyerde teslim edilmemiş sipariş var (fiş %), lütfen siparişleri onaylayınız.', fisler;
  end if;
  return new;
end $$;
drop trigger if exists hesap_bekleyen_kontrol on public.hesap_teslim;
create trigger hesap_bekleyen_kontrol before insert on public.hesap_teslim for each row execute function public.hesap_bekleyen_kontrol();
