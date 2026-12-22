-- İptal edilmiş sipariş, düzenleme penceresinde yeniden "Yeni Sipariş" yapılabilir (p: durum = 'yeni', onceki = 'iptal').
-- Plasiyer bir an boşaltılıp durumla birlikte geri yazılır: böylece mevcut tetikler moladaysa bekletir, değilse bildirimi bir kez gönderir.
do $do$
declare d text := pg_get_functiondef('public.siparis_duzenle(bigint, jsonb)'::regprocedure); a text := '  if p ? ''satirlar'' then
    if s.durum = ''teslim''';
begin
  if (length(d) - length(replace(d, a, ''))) <> length(a) then raise exception 'siparis_duzenle beklenen halde değil'; end if;
  execute replace(d, a, $yeni$  if p ? 'onceki' and p->>'onceki' <> s.durum then raise exception 'Bu siparişin durumu bu arada değişmiş. Pencereyi kapatıp listeyi yenileyin.'; end if;
  if p->>'durum' = 'yeni' and s.durum = 'iptal' then
    update siparis set plasiyer_id = null where id = p_id;
    update siparis set durum = 'yeni', teslim_zamani = null, odeme_durumu = case when odeme_durumu = 'tahsil_edildi' then 'tahsil_edilecek' else odeme_durumu end,
      plasiyer_id = case when p ? 'plasiyer_id' then (p->>'plasiyer_id')::int else s.plasiyer_id end where id = p_id;
    select * into s from siparis where id = p_id;
    if s.durum <> 'yeni' then raise exception 'Sipariş yeni siparişe çevrilemedi'; end if;
  end if;
$yeni$ || a);
end $do$;
