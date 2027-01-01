-- Çalışılmayan semtler seçim listelerinde çıkmaz; adresler ve müşteriler olduğu gibi kalır, istenince yeniden açılır
alter table public.semt add column if not exists aktif boolean not null default true;
update public.semt set aktif = false where ad = 'AKSAZ';
