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

interface EnAttenteBase {
  client_uuid: string;
  lieu_id: string;
  lignes: LigneInventaire[];
  note: string | null;
  tentatives: number;
  derniere_erreur: string | null;
}

/** Inventaire en attente d'envoi (file locale). `type` absent = ancienne version = inventaire */
export interface InventaireEnAttente extends EnAttenteBase {
  type?: 'inventaire';
  compte_le: string;
  texte_dicte: string | null;
}

/** Réception de marchandise en attente d'envoi */
export interface ReceptionEnAttente extends EnAttenteBase {
  type: 'reception';
  recu_le: string;
  fournisseur: string | null;
}

export type EnAttente = InventaireEnAttente | ReceptionEnAttente;
