-- =====================================================================
-- Besoin 1 : catalogue produits + inventaires
-- Tables, fonctions, RLS. Aucun accès pour le rôle anon.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Profils (1-1 avec auth.users) : rôle applicatif admin / operateur
-- ---------------------------------------------------------------------
create table public.profils (
  id uuid primary key references auth.users (id) on delete cascade,
  prenom text not null default '',
  role text not null default 'operateur' check (role in ('admin', 'operateur')),
  actif boolean not null default false,
  cree_le timestamptz not null default now()
);

comment on table public.profils is 'Utilisateurs connectés (admin, opérateur). Les déclarants n''ont pas de compte.';

-- ---------------------------------------------------------------------
-- Référentiels
-- ---------------------------------------------------------------------
create table public.lieux (
  id uuid primary key default gen_random_uuid(),
  nom text not null unique,
  actif boolean not null default true
);

create table public.familles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  libelle text not null,
  ordre int not null default 0
);

create table public.produits (
  id uuid primary key default gen_random_uuid(),
  famille_id uuid not null references public.familles (id) on delete restrict,
  nom text not null,
  alias text[] not null default '{}',
  unite text not null default 'unité',
  prix_achat numeric(10, 2) not null default 0 check (prix_achat >= 0),
  prix_vente numeric(10, 2) not null default 0 check (prix_vente >= 0),
  stock_securite numeric(10, 2) not null default 0 check (stock_securite >= 0),
  valorisable_don boolean not null default true,
  actif boolean not null default true,
  ordre int not null default 0,
  cree_le timestamptz not null default now(),
  unique (famille_id, nom)
);

create index produits_famille_idx on public.produits (famille_id);

-- ---------------------------------------------------------------------
-- Inventaires (non modifiables : une erreur se corrige par un nouvel inventaire)
-- ---------------------------------------------------------------------
create table public.inventaires (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null unique, -- généré par le téléphone : évite les doublons au renvoi
  lieu_id uuid not null references public.lieux (id) on delete restrict,
  saisi_par uuid not null default auth.uid() references public.profils (id) on delete restrict,
  compte_le timestamptz not null default now(), -- moment du comptage (côté téléphone)
  enregistre_le timestamptz not null default now(), -- moment de réception par le serveur
  texte_dicte text,
  note text
);

create index inventaires_compte_le_idx on public.inventaires (compte_le desc);
create index inventaires_saisi_par_idx on public.inventaires (saisi_par);
create index inventaires_lieu_idx on public.inventaires (lieu_id);

create table public.inventaire_lignes (
  inventaire_id uuid not null references public.inventaires (id) on delete cascade,
  produit_id uuid not null references public.produits (id) on delete restrict,
  quantite numeric(10, 2) not null check (quantite >= 0),
  primary key (inventaire_id, produit_id)
);

create index inventaire_lignes_produit_idx on public.inventaire_lignes (produit_id);

-- ---------------------------------------------------------------------
-- Rôle courant (SECURITY DEFINER pour éviter la récursion RLS sur profils)
-- ---------------------------------------------------------------------
create or replace function public.role_courant()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profils p where p.id = (select auth.uid()) and p.actif
$$;

revoke all on function public.role_courant() from public, anon;
grant execute on function public.role_courant() to authenticated;

-- ---------------------------------------------------------------------
-- Création automatique du profil à la création d'un compte.
-- Le tout premier compte devient admin actif ; les suivants sont des
-- opérateurs inactifs, à activer par l'admin.
-- ---------------------------------------------------------------------
create or replace function public.creer_profil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_premier boolean;
begin
  select not exists (select 1 from public.profils where role = 'admin') into v_premier;
  insert into public.profils (id, prenom, role, actif)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'prenom', ''), split_part(new.email, '@', 1)),
    case when v_premier then 'admin' else 'operateur' end,
    v_premier
  );
  return new;
end;
$$;

revoke all on function public.creer_profil() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.creer_profil();

-- ---------------------------------------------------------------------
-- Enregistrement atomique et idempotent d'un inventaire (RLS appliqué)
-- ---------------------------------------------------------------------
create or replace function public.enregistrer_inventaire(
  p_client_uuid uuid,
  p_lieu_id uuid,
  p_lignes jsonb,
  p_compte_le timestamptz default null,
  p_texte_dicte text default null,
  p_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_compte_le timestamptz;
begin
  if coalesce(public.role_courant(), '') not in ('admin', 'operateur') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Inventaire vide' using errcode = '22023';
  end if;

  -- Déjà reçu (renvoi après coupure réseau) : on renvoie l'existant
  select id into v_id from public.inventaires where client_uuid = p_client_uuid;
  if found then
    return v_id;
  end if;

  -- Date de comptage : jamais dans le futur, au plus 7 jours en arrière
  v_compte_le := least(coalesce(p_compte_le, now()), now());
  v_compte_le := greatest(v_compte_le, now() - interval '7 days');

  begin
    insert into public.inventaires (client_uuid, lieu_id, saisi_par, compte_le, texte_dicte, note)
    values (p_client_uuid, p_lieu_id, (select auth.uid()), v_compte_le,
            left(p_texte_dicte, 2000), left(p_note, 500))
    returning id into v_id;
  exception when unique_violation then
    select id into v_id from public.inventaires where client_uuid = p_client_uuid;
    return v_id;
  end;

  insert into public.inventaire_lignes (inventaire_id, produit_id, quantite)
  select v_id, (e ->> 'produit_id')::uuid, (e ->> 'quantite')::numeric
  from jsonb_array_elements(p_lignes) e;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_inventaire(uuid, uuid, jsonb, timestamptz, text, text) from public, anon;
grant execute on function public.enregistrer_inventaire(uuid, uuid, jsonb, timestamptz, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Droits de table : rien pour anon, le strict nécessaire pour authenticated
-- ---------------------------------------------------------------------
revoke all on public.profils, public.lieux, public.familles, public.produits,
  public.inventaires, public.inventaire_lignes from anon, authenticated;

grant select, update on public.profils to authenticated;
grant select, insert, update, delete on public.lieux, public.familles, public.produits to authenticated;
grant select, insert, delete on public.inventaires, public.inventaire_lignes to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.profils enable row level security;
alter table public.lieux enable row level security;
alter table public.familles enable row level security;
alter table public.produits enable row level security;
alter table public.inventaires enable row level security;
alter table public.inventaire_lignes enable row level security;

-- profils : chacun lit le sien, l'admin lit et modifie tout
create policy profils_select on public.profils for select to authenticated
  using (id = (select auth.uid()) or (select public.role_courant()) = 'admin');
create policy profils_update_admin on public.profils for update to authenticated
  using ((select public.role_courant()) = 'admin')
  with check ((select public.role_courant()) = 'admin');

-- référentiels : lecture pour l'équipe, écriture admin
create policy lieux_select on public.lieux for select to authenticated
  using ((select public.role_courant()) in ('admin', 'operateur'));
create policy lieux_insert_admin on public.lieux for insert to authenticated
  with check ((select public.role_courant()) = 'admin');
create policy lieux_update_admin on public.lieux for update to authenticated
  using ((select public.role_courant()) = 'admin') with check ((select public.role_courant()) = 'admin');
create policy lieux_delete_admin on public.lieux for delete to authenticated
  using ((select public.role_courant()) = 'admin');

create policy familles_select on public.familles for select to authenticated
  using ((select public.role_courant()) in ('admin', 'operateur'));
create policy familles_insert_admin on public.familles for insert to authenticated
  with check ((select public.role_courant()) = 'admin');
create policy familles_update_admin on public.familles for update to authenticated
  using ((select public.role_courant()) = 'admin') with check ((select public.role_courant()) = 'admin');
create policy familles_delete_admin on public.familles for delete to authenticated
  using ((select public.role_courant()) = 'admin');

create policy produits_select on public.produits for select to authenticated
  using ((select public.role_courant()) in ('admin', 'operateur'));
create policy produits_insert_admin on public.produits for insert to authenticated
  with check ((select public.role_courant()) = 'admin');
create policy produits_update_admin on public.produits for update to authenticated
  using ((select public.role_courant()) = 'admin') with check ((select public.role_courant()) = 'admin');
create policy produits_delete_admin on public.produits for delete to authenticated
  using ((select public.role_courant()) = 'admin');

-- inventaires : l'équipe insère pour elle-même ; l'admin lit tout et supprime
create policy inventaires_insert on public.inventaires for insert to authenticated
  with check (
    (select public.role_courant()) in ('admin', 'operateur')
    and saisi_par = (select auth.uid())
  );
create policy inventaires_select on public.inventaires for select to authenticated
  using (
    (select public.role_courant()) = 'admin'
    or ((select public.role_courant()) = 'operateur' and saisi_par = (select auth.uid()))
  );
create policy inventaires_delete_admin on public.inventaires for delete to authenticated
  using ((select public.role_courant()) = 'admin');

create policy lignes_insert on public.inventaire_lignes for insert to authenticated
  with check (
    (select public.role_courant()) in ('admin', 'operateur')
    and exists (
      select 1 from public.inventaires i
      where i.id = inventaire_id and i.saisi_par = (select auth.uid())
    )
  );
create policy lignes_select on public.inventaire_lignes for select to authenticated
  using (
    (select public.role_courant()) = 'admin'
    or exists (
      select 1 from public.inventaires i
      where i.id = inventaire_id and i.saisi_par = (select auth.uid())
    )
  );
create policy lignes_delete_admin on public.inventaire_lignes for delete to authenticated
  using ((select public.role_courant()) = 'admin');
