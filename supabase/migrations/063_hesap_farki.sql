-- Hesap kapatılırken kalan nakit farkı saklanır (alınan − olması gereken): Günlük Kasa'daki renkli kutu bundan okunur
alter table public.hesap_teslim add column if not exists nakit_fark numeric(12,2);
