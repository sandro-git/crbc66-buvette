-- =====================================================================
-- Données de départ : lieu, 4 familles, produits d'exemple.
-- Les prix sont des exemples à corriger dans l'écran admin.
-- Idempotent : peut être rejoué sans créer de doublons.
-- =====================================================================

insert into public.lieux (nom) values ('Gymnase CRBC66')
on conflict (nom) do nothing;

insert into public.familles (code, libelle, ordre) values
  ('boissons_froides', 'Boissons froides', 1),
  ('boissons_chaudes', 'Boissons chaudes', 2),
  ('sucre', 'Sucré', 3),
  ('sale', 'Salé', 4)
on conflict (code) do nothing;

insert into public.produits (famille_id, nom, alias, unite, prix_achat, prix_vente, ordre)
select f.id, p.nom, p.alias, p.unite, p.prix_achat, p.prix_vente, p.ordre
from (values
  ('boissons_froides', 'Coca-Cola 33 cl', array['coca', 'coca cola'], 'canette', 0.45, 1.50, 1),
  ('boissons_froides', 'Coca-Cola Zéro 33 cl', array['coca zero', 'zero'], 'canette', 0.45, 1.50, 2),
  ('boissons_froides', 'Ice Tea 33 cl', array['ice tea', 'thé glacé'], 'canette', 0.40, 1.50, 3),
  ('boissons_froides', 'Orangina 33 cl', array['orangina'], 'canette', 0.50, 1.50, 4),
  ('boissons_froides', 'Eau 50 cl', array['eau', 'bouteille d''eau'], 'bouteille', 0.20, 1.00, 5),
  ('boissons_chaudes', 'Café', array['cafe', 'café', 'expresso'], 'dosette', 0.25, 1.00, 1),
  ('boissons_chaudes', 'Thé', array['the', 'thé'], 'sachet', 0.10, 1.00, 2),
  ('boissons_chaudes', 'Chocolat chaud', array['chocolat', 'choco'], 'dosette', 0.35, 1.50, 3),
  ('sucre', 'Kinder Bueno', array['kinder bueno', 'bueno'], 'barre', 0.70, 1.50, 1),
  ('sucre', 'Twix', array['twix'], 'barre', 0.50, 1.00, 2),
  ('sucre', 'Crêpe', array['crepe', 'crêpe'], 'pièce', 0.30, 1.50, 3),
  ('sucre', 'Bonbons (sachet)', array['bonbons', 'bonbon', 'sachet de bonbons'], 'sachet', 0.40, 1.00, 4),
  ('sale', 'Chips', array['chips'], 'sachet', 0.30, 1.00, 1),
  ('sale', 'Hot-dog', array['hot dog', 'hotdog', 'saucisse'], 'pièce', 0.80, 3.00, 2),
  ('sale', 'Croque-monsieur', array['croque', 'croque monsieur'], 'pièce', 0.90, 3.00, 3)
) as p(famille_code, nom, alias, unite, prix_achat, prix_vente, ordre)
join public.familles f on f.code = p.famille_code
on conflict (famille_id, nom) do nothing;
