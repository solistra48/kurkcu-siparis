-- "Yolda" adımı kullanılmıyor: sipariş bekler ya da teslim olur
create or replace function public.siparis_teslim_geri_al(p_siparis bigint) returns void language plpgsql set search_path to 'public' as $$
begin
  update tahsilat set durum = 'silindi' where siparis_id = p_siparis and durum = 'islemde';
  update siparis set durum = 'yeni', teslim_zamani = null, odeme_durumu = 'tahsil_edilecek' where id = p_siparis and durum = 'teslim';
end $$;
revoke execute on function public.siparis_yolda(bigint) from authenticated;
