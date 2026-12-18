-- "Tekrar aradı, plasiyere bildir": uyarı yazılınca plasiyerin telefonuna anlık bildirim gider
create or replace function public.siparis_uyari_tetik() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  if new.tur is distinct from 'tekrar_aradi' then return new; end if;
  perform net.http_post(
    url := 'https://cmxqrhcakbifevavgtff.supabase.co/functions/v1/bildirim-gonder',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-yedek-anahtar', (select decrypted_secret from vault.decrypted_secrets where name = 'yedek_anahtar')),
    body := jsonb_build_object('siparis_id', new.siparis_id, 'uyari_id', new.id), timeout_milliseconds := 10000);
  return new;
exception when others then return new; -- bildirim gidemese de uyarı kaydı kalsın
end $function$;
revoke execute on function public.siparis_uyari_tetik() from public, anon, authenticated;
drop trigger if exists siparis_uyari_bildirim on public.siparis_uyari;
create trigger siparis_uyari_bildirim after insert on public.siparis_uyari for each row execute function public.siparis_uyari_tetik();
