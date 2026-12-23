-- Arniva fişe kendi kimliğini verir; yazdığı fişin kimliği saklanır, yeniden gönderimde önce onunla aranır
alter table public.arniva_tahsilat add column if not exists fis_id text;
