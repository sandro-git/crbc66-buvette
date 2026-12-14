-- =====================================================================
-- Tests RLS du besoin 2 (réceptions, calendrier). Rien n'est conservé :
-- le bloc se termine par une exception qui donne le bilan.
-- Résultat attendu : « BILAN RLS BESOIN 2 : 11/11 OK ».
-- =====================================================================
do $$
declare
  v_admin uuid := gen_random_uuid();
  v_op uuid := gen_random_uuid();
  v_op2 uuid := gen_random_uuid();
  v_lieu uuid;
  v_produit uuid;
  v_rec uuid;
  v_rec2 uuid;
  v_n int;
  v_ok int := 0;
  v_total int := 0;
  v_echecs text := '';
begin
  insert into auth.users (id, email, instance_id, aud, role, raw_user_meta_data) values
    (v_admin, 'admin-t2@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}'),
    (v_op, 'op-t2@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}'),
    (v_op2, 'op2-t2@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}');
  update public.profils set role = 'admin', actif = true where id = v_admin;
  update public.profils set role = 'operateur', actif = true where id in (v_op, v_op2);
  select id into v_lieu from public.lieux limit 1;
  select id into v_produit from public.produits limit 1;

  -- ANON
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v_total := v_total + 1;
  begin
    perform count(*) from public.receptions;
    v_echecs := v_echecs || ' [anon lit réceptions]';
  exception when insufficient_privilege then v_ok := v_ok + 1;
  end;
  v_total := v_total + 1;
  begin
    perform count(*) from public.calendrier;
    v_echecs := v_echecs || ' [anon lit calendrier]';
  exception when insufficient_privilege then v_ok := v_ok + 1;
  end;

  -- OPÉRATEUR
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_op, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  v_rec := public.enregistrer_reception('22222222-2222-2222-2222-222222222222', v_lieu,
    jsonb_build_array(jsonb_build_object('produit_id', v_produit, 'quantite', 24)));
  if v_rec is not null then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur n''enregistre pas]'; end if;
  v_total := v_total + 1;
  v_rec2 := public.enregistrer_reception('22222222-2222-2222-2222-222222222222', v_lieu,
    jsonb_build_array(jsonb_build_object('produit_id', v_produit, 'quantite', 99)));
  if v_rec2 = v_rec then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [doublon au renvoi]'; end if;
  v_total := v_total + 1;
  delete from public.receptions where id = v_rec;
  get diagnostics v_n = row_count;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur supprime]'; end if;
  v_total := v_total + 1;
  select count(*) into v_n from public.calendrier;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur lit calendrier]'; end if;
  v_total := v_total + 1;
  begin
    insert into public.calendrier (lieu_id, date_weekend, nb_matchs_domicile) values (v_lieu, '2099-01-03', 2);
    v_echecs := v_echecs || ' [opérateur écrit calendrier]';
  exception when insufficient_privilege then v_ok := v_ok + 1;
  end;

  -- AUTRE OPÉRATEUR
  perform set_config('request.jwt.claims', json_build_object('sub', v_op2, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  select count(*) into v_n from public.receptions where id = v_rec;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur voit la réception d''un autre]'; end if;

  -- ADMIN
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  select quantite into v_n from public.reception_lignes where reception_id = v_rec;
  if v_n = 24 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [admin ne lit pas la bonne quantité]'; end if;
  v_total := v_total + 1;
  insert into public.calendrier (lieu_id, date_weekend, nb_matchs_domicile) values (v_lieu, '2099-01-03', 2);
  select count(*) into v_n from public.calendrier where date_weekend = '2099-01-03';
  if v_n = 1 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [admin n''écrit pas le calendrier]'; end if;
  v_total := v_total + 1;
  delete from public.receptions where id = v_rec;
  get diagnostics v_n = row_count;
  if v_n = 1 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [admin ne supprime pas]'; end if;

  raise exception 'BILAN RLS BESOIN 2 : %/% OK%', v_ok, v_total,
    case when v_echecs = '' then '' else ' — ÉCHECS :' || v_echecs end;
end;
$$;
