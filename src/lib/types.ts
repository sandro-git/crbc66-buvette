// Types partagés, alignés sur la migration 20261214000001_besoin1_inventaire.sql

export type Role = 'admin' | 'operateur';

export interface Profil {
  id: string;
  prenom: string;
  role: Role;
  actif: boolean;
}

export interface Famille {
  id: string;
  code: string;
  libelle: string;
  ordre: number;
}

export interface Produit {
  id: string;
  famille_id: string;
  nom: string;
  alias: string[];
  unite: string;
  prix_achat: number;
  prix_vente: number;
  stock_securite: number;
  valorisable_don: boolean;
  actif: boolean;
  ordre: number;
}

export interface Lieu {
  id: string;
  nom: string;
  actif: boolean;
}

export interface Catalogue {
  familles: Famille[];
  produits: Produit[];
  lieux: Lieu[];
}

export interface LigneInventaire {
  produit_id: string;
  quantite: number;
}

/** Inventaire en attente d'envoi (file locale) */
export interface InventaireEnAttente {
  client_uuid: string;
  lieu_id: string;
  lignes: LigneInventaire[];
  compte_le: string;
  texte_dicte: string | null;
  note: string | null;
  tentatives: number;
  derniere_erreur: string | null;
}
