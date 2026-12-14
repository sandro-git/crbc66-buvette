-- =====================================================================
-- Tests du journal des lectures de facture. Rien n'est conservé :
-- le bloc se termine par une exception qui donne le bilan.
-- Résultat attendu : « BILAN LECTURE FACTURE : 8/8 OK ».
-- =====================================================================
do $$
declare
  v_admin uuid := gen_random_uuid();
  v_op uuid := gen_random_uuid();
  v_inactif uuid := gen_random_uuid();
  v_id uuid;
  v_n int;
  v_ok int := 0;
  v_total int := 0;
  v_echecs text := '';
begin
  insert into auth.users (id, email, instance_id, aud, role, raw_user_meta_data) values
    (v_admin, 'admin-t3@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}'),
    (v_op, 'op-t3@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}'),
    (v_inactif, 'inactif-t3@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}');
  update public.profils set role = 'admin', actif = true where id = v_admin;
  update public.profils set role = 'operateur', actif = true where id = v_op;
  update public.profils set role = 'operateur', actif = false where id = v_inactif;

  -- ANON : aucune lecture, aucune réservation
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  v_total := v_total + 1;
  begin
    perform count(*) from public.lectures_facture;
    v_echecs := v_echecs || ' [anon lit le journal]';
  exception when insufficient_privilege then v_ok := v_ok + 1;
  end;
  v_total := v_total + 1;
  begin
    perform public.reserver_lecture_facture();
    v_echecs := v_echecs || ' [anon réserve]';
  exception when insufficient_privilege then v_ok := v_ok + 1;
  end;

  -- COMPTE INACTIF : refusé
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_inactif, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  begin
    perform public.reserver_lecture_facture();
    v_echecs := v_echecs || ' [inactif réserve]';
  exception when insufficient_privilege then v_ok := v_ok + 1;
  end;

  -- OPÉRATEUR : réserve et clôture, mais ne lit pas le journal et n'écrit pas directement
  perform set_config('request.jwt.claims', json_build_object('sub', v_op, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  v_id := public.reserver_lecture_facture();
  if v_id is not null then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur ne réserve pas]'; end if;
  perform public.terminer_lecture_facture(v_id, 'ok', 'test', 1000, 200, 3);
  v_total := v_total + 1;
  select count(*) into v_n from public.lectures_facture;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur lit le journal]'; end if;
  v_total := v_total + 1;
  begin
    insert into public.lectures_facture (utilisateur) values (v_op);
    v_echecs := v_echecs || ' [opérateur écrit directement]';
  exception when insufficient_privilege then v_ok := v_ok + 1;
  end;

  -- LIMITE : 20 lectures sur 24 h (19 de plus)
  for i in 1..19 loop perform public.reserver_lecture_facture(); end loop;
  v_total := v_total + 1;
  begin
    perform public.reserver_lecture_facture();
    v_echecs := v_echecs || ' [limite par personne non appliquée]';
  exception when raise_exception then v_ok := v_ok + 1;
  end;

  -- ADMIN : lit le journal, avec la clôture faite par l'opérateur
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  select count(*) into v_n from public.lectures_facture where id = v_id and statut = 'ok' and tokens_entree = 1000;
  if v_n = 1 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [admin ne voit pas la lecture clôturée]'; end if;

  raise exception 'BILAN LECTURE FACTURE : %/% OK%', v_ok, v_total,
    case when v_echecs = '' then '' else ' — ÉCHECS :' || v_echecs end;
end;
$$;
