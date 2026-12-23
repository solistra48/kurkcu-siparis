-- Teslimde plasiyer her siparişte "Avans (Kredi Kartı)" seçebilir: ödeme kart olarak gelir, avans işaretiyle yazılır.
do $d$
declare v text := pg_get_functiondef('public.siparis_teslim_parcali(bigint,jsonb,jsonb)'::regprocedure); a text; b text;
begin
  if position('avans' in v) > 0 then return; end if;
  a := $$vade = nullif(v_ana->>'vade', '')::date where id = v_ilk;$$;
  if position(a in v) = 0 or position($$pos_id, plasiyer_id, aciklama, vade)$$ in v) = 0 or position($$nullif(x->>'vade', '')::date
  from jsonb_array_elements$$ in v) = 0 then raise exception 'Beklenen satır bulunamadı'; end if;
  v := replace(v, a, $$vade = nullif(v_ana->>'vade', '')::date, avans = avans or (yontem = 'kart' and coalesce(v_ana->>'avans' = 'true', false)) where id = v_ilk;$$);
  v := replace(v, $$pos_id, plasiyer_id, aciklama, vade)$$, $$pos_id, plasiyer_id, aciklama, vade, avans)$$);
  execute replace(v, $$nullif(x->>'vade', '')::date
  from jsonb_array_elements$$, $$nullif(x->>'vade', '')::date, x->>'yontem' = 'kart' and coalesce(x->>'avans' = 'true', false)
  from jsonb_array_elements$$);
end $d$;
