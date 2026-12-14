-- =====================================================================
-- Besoin 2 : réceptions de marchandise + calendrier des matchs.
-- La consommation et la suggestion de commande sont calculées côté
-- application (src/lib/commande.ts) pour afficher le détail du calcul.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Réceptions (livraisons, achats en magasin) : non modifiables,
-- une erreur se corrige en supprimant (admin) puis en ressaisissant.
-- ---------------------------------------------------------------------
create table public.receptions (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null unique, -- idempotence des renvois hors ligne
  lieu_id uuid not null references public.lieux (id) on delete restrict,
  saisi_par uuid not null default auth.uid() references public.profils (id) on delete restrict,
  recu_le timestamptz not null default now(), -- moment où la marchandise est entrée en stock
  enregistre_le timestamptz not null default now(),
  fournisseur text,
  note text
);

create index receptions_recu_le_idx on public.receptions (recu_le desc);
create index receptions_saisi_par_idx on public.receptions (saisi_par);
create index receptions_lieu_idx on public.receptions (lieu_id);

create table public.reception_lignes (
  reception_id uuid not null references public.receptions (id) on delete cascade,
  produit_id uuid not null references public.produits (id) on delete restrict,
  quantite numeric(10, 2) not null check (quantite > 0),
  primary key (reception_id, produit_id)
);

create index reception_lignes_produit_idx on public.reception_lignes (produit_id);

-- ---------------------------------------------------------------------
-- Calendrier : nombre de matchs à domicile par week-end (saisie manuelle)
-- ---------------------------------------------------------------------
create table public.calendrier (
  id uuid primary key default gen_random_uuid(),
  lieu_id uuid not null references public.lieux (id) on delete restrict,
  date_weekend date not null, -- en général le samedi
  nb_matchs_domicile int not null check (nb_matchs_domicile between 0 and 50),
  note text,
  unique (lieu_id, date_weekend)
);

create index calendrier_lieu_idx on public.calendrier (lieu_id);

-- ---------------------------------------------------------------------
-- Enregistrement atomique et idempotent d'une réception (RLS appliqué)
-- ---------------------------------------------------------------------
create or replace function public.enregistrer_reception(
  p_client_uuid uuid,
  p_lieu_id uuid,
  p_lignes jsonb,
  p_recu_le timestamptz default null,
  p_fournisseur text default null,
  p_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_recu_le timestamptz;
begin
  if coalesce(public.role_courant(), '') not in ('admin', 'operateur') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Réception vide' using errcode = '22023';
  end if;

  select id into v_id from public.receptions where client_uuid = p_client_uuid;
  if found then
    return v_id;
  end if;

  -- Date de réception : jamais dans le futur, au plus 60 jours en arrière
  v_recu_le := least(coalesce(p_recu_le, now()), now());
  v_recu_le := greatest(v_recu_le, now() - interval '60 days');

  begin
    insert into public.receptions (client_uuid, lieu_id, saisi_par, recu_le, fournisseur, note)
    values (p_client_uuid, p_lieu_id, (select auth.uid()), v_recu_le,
            left(p_fournisseur, 100), left(p_note, 500))
    returning id into v_id;
  exception when unique_violation then
    select id into v_id from public.receptions where client_uuid = p_client_uuid;
    return v_id;
  end;

  insert into public.reception_lignes (reception_id, produit_id, quantite)
  select v_id, (e ->> 'produit_id')::uuid, (e ->> 'quantite')::numeric
  from jsonb_array_elements(p_lignes) e;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_reception(uuid, uuid, jsonb, timestamptz, text, text) from public, anon;
grant execute on function public.enregistrer_reception(uuid, uuid, jsonb, timestamptz, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Droits et RLS
-- ---------------------------------------------------------------------
revoke all on public.receptions, public.reception_lignes, public.calendrier from anon, authenticated;
grant select, insert, delete on public.receptions, public.reception_lignes to authenticated;
grant select, insert, update, delete on public.calendrier to authenticated;

alter table public.receptions enable row level security;
alter table public.reception_lignes enable row level security;
alter table public.calendrier enable row level security;

-- réceptions : l'équipe saisit pour elle-même ; l'admin voit tout et supprime
create policy receptions_insert on public.receptions for insert to authenticated
  with check (
    (select public.role_courant()) in ('admin', 'operateur')
    and saisi_par = (select auth.uid())
  );
create policy receptions_select on public.receptions for select to authenticated
  using (
    (select public.role_courant()) = 'admin'
    or ((select public.role_courant()) = 'operateur' and saisi_par = (select auth.uid()))
  );
create policy receptions_delete_admin on public.receptions for delete to authenticated
  using ((select public.role_courant()) = 'admin');

create policy reception_lignes_insert on public.reception_lignes for insert to authenticated
  with check (
    (select public.role_courant()) in ('admin', 'operateur')
    and exists (
      select 1 from public.receptions r
      where r.id = reception_id and r.saisi_par = (select auth.uid())
    )
  );
create policy reception_lignes_select on public.reception_lignes for select to authenticated
  using (
    (select public.role_courant()) = 'admin'
    or exists (
      select 1 from public.receptions r
      where r.id = reception_id and r.saisi_par = (select auth.uid())
    )
  );
create policy reception_lignes_delete_admin on public.reception_lignes for delete to authenticated
  using ((select public.role_courant()) = 'admin');

-- calendrier : réservé à l'admin
create policy calendrier_select_admin on public.calendrier for select to authenticated
  using ((select public.role_courant()) = 'admin');
create policy calendrier_insert_admin on public.calendrier for insert to authenticated
  with check ((select public.role_courant()) = 'admin');
create policy calendrier_update_admin on public.calendrier for update to authenticated
  using ((select public.role_courant()) = 'admin') with check ((select public.role_courant()) = 'admin');
create policy calendrier_delete_admin on public.calendrier for delete to authenticated
  using ((select public.role_courant()) = 'admin');
