-- Sipariş Al'daki WhatsApp düğmesinin hazır mesajları. IBAN'ı işletme kendisi yazar.
create table if not exists public.whatsapp_mesaj (id int generated always as identity primary key, ad text not null, metin text not null default '', sira int not null default 100);
alter table public.whatsapp_mesaj enable row level security;
create policy personel_okur on public.whatsapp_mesaj for select using (personel_mi());
create policy yonetici_yazar on public.whatsapp_mesaj for all using (yonetici_mi()) with check (yonetici_mi());
revoke all on public.whatsapp_mesaj from anon;
grant select, insert, update, delete on public.whatsapp_mesaj to authenticated;
insert into public.whatsapp_mesaj (ad, metin, sira) values
  ('IBAN gönder', E'Merhaba, Kürkçü Ticaret.\nÖdemenizi aşağıdaki hesaba yapabilirsiniz.\n\nIBAN: (buraya IBAN yazın)\nAd: (buraya hesap adını yazın)\n\nTutar: {tutar}', 1),
  ('Görsel iste', E'Merhaba, Kürkçü Ticaret.\nÜrünün fotoğrafını buradan gönderebilir misiniz?', 2),
  ('Konum iste', E'Merhaba, Kürkçü Ticaret.\nAdresinizi kolay bulabilmemiz için konumunuzu gönderebilir misiniz?', 3);
