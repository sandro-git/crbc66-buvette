-- =====================================================================
-- Tests des politiques RLS du besoin 1.
-- Tout se passe dans un bloc DO qui se termine VOLONTAIREMENT par une
-- exception : rien n'est conservé en base, et le message final donne le bilan.
-- Lancer dans l'éditeur SQL Supabase (ou via le MCP execute_sql).
-- Résultat attendu : « BILAN RLS : X/X OK ».
-- =====================================================================
do $$
declare
  v_admin uuid := gen_random_uuid();
  v_op uuid := gen_random_uuid();
  v_op2 uuid := gen_random_uuid();
  v_inactif uuid := gen_random_uuid();
  v_lieu uuid;
  v_produit uuid;
  v_inv uuid;
  v_inv2 uuid;
  v_n int;
  v_ok int := 0;
  v_total int := 0;
  v_echecs text := '';
  v_admin_existant boolean;

begin
  select exists (select 1 from public.profils where role = 'admin') into v_admin_existant;

  -- Comptes de test (le trigger crée les profils)
  insert into auth.users (id, email, instance_id, aud, role, raw_user_meta_data)
  values
    (v_admin, 'admin-test@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{"prenom":"AdminTest"}'),
    (v_op, 'op-test@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{"prenom":"OpTest"}'),
    (v_op2, 'op2-test@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{"prenom":"Op2Test"}'),
    (v_inactif, 'inactif-test@exemple.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}');

  -- Si un vrai admin existe déjà, le compte de test n'est pas admin : on le force
  update public.profils set role = 'admin', actif = true where id = v_admin;
  update public.profils set actif = true where id in (v_op, v_op2);

  v_total := v_total + 1;
  if (select actif from public.profils where id = v_inactif) = false
     and (select role from public.profils where id = v_inactif) = 'operateur' then
    v_ok := v_ok + 1;
  else
    v_echecs := v_echecs || ' [nouveau compte = opérateur inactif]';
  end if;

  select id into v_lieu from public.lieux limit 1;
  select id into v_produit from public.produits limit 1;

  -- ---------- ANON : aucun accès ----------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);

  v_total := v_total + 1;
  begin
    perform count(*) from public.produits;
    v_echecs := v_echecs || ' [anon lit produits]';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  v_total := v_total + 1;
  begin
    perform public.enregistrer_inventaire(gen_random_uuid(), v_lieu, jsonb_build_array(jsonb_build_object('produit_id', v_produit, 'quantite', 1)));
    v_echecs := v_echecs || ' [anon enregistre un inventaire]';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  -- ---------- OPÉRATEUR ----------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_op, 'role', 'authenticated')::text, true);

  v_total := v_total + 1;
  select count(*) into v_n from public.produits;
  if v_n > 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur ne lit pas produits]'; end if;

  v_total := v_total + 1;
  update public.produits set prix_vente = 99 where id = v_produit;
  get diagnostics v_n = row_count;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur modifie un prix]'; end if;

  v_total := v_total + 1;
  v_inv := public.enregistrer_inventaire('11111111-1111-1111-1111-111111111111', v_lieu,
    jsonb_build_array(jsonb_build_object('produit_id', v_produit, 'quantite', 7)));
  if v_inv is not null then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur n''enregistre pas]'; end if;

  -- Idempotence : même client_uuid -> même inventaire, pas de doublon
  v_total := v_total + 1;
  v_inv2 := public.enregistrer_inventaire('11111111-1111-1111-1111-111111111111', v_lieu,
    jsonb_build_array(jsonb_build_object('produit_id', v_produit, 'quantite', 8)));
  if v_inv2 = v_inv then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [doublon au renvoi]'; end if;

  v_total := v_total + 1;
  begin
    insert into public.inventaires (client_uuid, lieu_id, saisi_par) values (gen_random_uuid(), v_lieu, v_op2);
    v_echecs := v_echecs || ' [opérateur saisit au nom d''un autre]';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  v_total := v_total + 1;
  delete from public.inventaires where id = v_inv;
  get diagnostics v_n = row_count;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur supprime un inventaire]'; end if;

  v_total := v_total + 1;
  update public.profils set role = 'admin' where id = v_op;
  get diagnostics v_n = row_count;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur se promeut admin]'; end if;

  -- ---------- SECOND OPÉRATEUR : ne voit pas les saisies du premier ----------
  perform set_config('request.jwt.claims', json_build_object('sub', v_op2, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  select count(*) into v_n from public.inventaires where id = v_inv;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [opérateur voit les saisies d''un autre]'; end if;

  -- ---------- COMPTE INACTIF : rien ----------
  perform set_config('request.jwt.claims', json_build_object('sub', v_inactif, 'role', 'authenticated')::text, true);
  v_total := v_total + 1;
  select count(*) into v_n from public.produits;
  if v_n = 0 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [compte inactif lit produits]'; end if;

  v_total := v_total + 1;
  begin
    perform public.enregistrer_inventaire(gen_random_uuid(), v_lieu, jsonb_build_array(jsonb_build_object('produit_id', v_produit, 'quantite', 1)));
    v_echecs := v_echecs || ' [compte inactif enregistre]';
  exception when insufficient_privilege then
    v_ok := v_ok + 1;
  end;

  -- ---------- ADMIN ----------
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  v_total := v_total + 1;
  select count(*) into v_n from public.inventaires where id = v_inv;
  if v_n = 1 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [admin ne voit pas tout]'; end if;

  v_total := v_total + 1;
  select quantite into v_n from public.inventaire_lignes where inventaire_id = v_inv;
  if v_n = 7 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [quantité incorrecte]'; end if;

  v_total := v_total + 1;
  update public.produits set prix_vente = prix_vente where id = v_produit;
  get diagnostics v_n = row_count;
  if v_n = 1 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [admin ne modifie pas un produit]'; end if;

  v_total := v_total + 1;
  delete from public.inventaires where id = v_inv;
  get diagnostics v_n = row_count;
  if v_n = 1 then v_ok := v_ok + 1; else v_echecs := v_echecs || ' [admin ne supprime pas]'; end if;

  raise exception 'BILAN RLS : %/% OK%', v_ok, v_total,
    case when v_echecs = '' then '' else ' — ÉCHECS :' || v_echecs end;
end;
$$;
