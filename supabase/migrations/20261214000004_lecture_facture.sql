-- =====================================================================
-- Lecture de facture par photo (Edge Function « lire-facture » + API Claude).
-- Chaque lecture est payante : ce journal sert de limite de débit
-- (par personne et pour tout le club) et de suivi des coûts pour l'admin.
-- La photo n'est jamais stockée.
-- =====================================================================

create table public.lectures_facture (
  id uuid primary key default gen_random_uuid(),
  utilisateur uuid not null default auth.uid() references public.profils (id) on delete restrict,
  cree_le timestamptz not null default now(),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'ok', 'erreur')),
  modele text,
  tokens_entree int check (tokens_entree >= 0),
  tokens_sortie int check (tokens_sortie >= 0),
  nb_lignes int check (nb_lignes >= 0)
);

create index lectures_facture_utilisateur_idx on public.lectures_facture (utilisateur, cree_le desc);
create index lectures_facture_cree_le_idx on public.lectures_facture (cree_le desc);

-- ---------------------------------------------------------------------
-- Réserve une lecture si les limites le permettent.
-- Limites : 20 par personne sur 24 h glissantes, 300 par mois pour le club.
-- SECURITY DEFINER pour compter les lectures de tout le club sans les exposer.
-- ---------------------------------------------------------------------
create or replace function public.reserver_lecture_facture()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.role_courant();
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_role is null or v_role not in ('admin', 'operateur') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  -- évite que deux appels simultanés dépassent la limite
  perform pg_advisory_xact_lock(hashtext('lectures_facture'));

  if (select count(*) from public.lectures_facture
      where utilisateur = v_uid and cree_le > now() - interval '24 hours') >= 20 then
    raise exception 'LIMITE_PERSONNE' using errcode = 'P0001';
  end if;

  if (select count(*) from public.lectures_facture
      where cree_le >= date_trunc('month', now())) >= 300 then
    raise exception 'LIMITE_CLUB' using errcode = 'P0001';
  end if;

  insert into public.lectures_facture (utilisateur) values (v_uid) returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Clôture d'une lecture (résultat + consommation) par son auteur
-- ---------------------------------------------------------------------
create or replace function public.terminer_lecture_facture(
  p_id uuid,
  p_statut text,
  p_modele text default null,
  p_tokens_entree int default null,
  p_tokens_sortie int default null,
  p_nb_lignes int default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_statut not in ('ok', 'erreur') then
    raise exception 'Statut invalide' using errcode = '22023';
  end if;
  update public.lectures_facture
     set statut = p_statut,
         modele = left(p_modele, 60),
         tokens_entree = p_tokens_entree,
         tokens_sortie = p_tokens_sortie,
         nb_lignes = p_nb_lignes
   where id = p_id
     and utilisateur = auth.uid()
     and statut = 'en_cours';
end;
$$;

revoke all on function public.reserver_lecture_facture() from public, anon;
revoke all on function public.terminer_lecture_facture(uuid, text, text, int, int, int) from public, anon;
grant execute on function public.reserver_lecture_facture() to authenticated;
grant execute on function public.terminer_lecture_facture(uuid, text, text, int, int, int) to authenticated;

-- ---------------------------------------------------------------------
-- Droits et RLS : écriture uniquement via les fonctions ci-dessus,
-- lecture réservée à l'admin (suivi des coûts).
-- ---------------------------------------------------------------------
revoke all on public.lectures_facture from anon, authenticated;
grant select on public.lectures_facture to authenticated;

alter table public.lectures_facture enable row level security;

create policy lectures_facture_select_admin on public.lectures_facture for select to authenticated
  using ((select public.role_courant()) = 'admin');
