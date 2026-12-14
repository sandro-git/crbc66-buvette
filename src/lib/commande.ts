// Aide à la commande : consommation par période et suggestion.
// Fonctions pures, testées dans tests/commande.test.ts. Règle volontairement simple :
//   consommation = stock début + réceptions de la période − stock fin
//   moyenne par match = consommation ÷ matchs joués dans la période
//   commande = arrondi supérieur (moyenne × matchs prévus + stock de sécurité − stock actuel), jamais négative

import { dernierComptageParProduit, type InventaireStock } from './stock';

export interface ReceptionStock {
  recu_le: string; // ISO
  lignes: { produit_id: string; quantite: number }[];
}

export type StatutConso = 'ok' | 'non_compte' | 'incoherent';

export interface LigneConso {
  stockDebut: number | null;
  achats: number;
  stockFin: number | null;
  consommation: number | null; // null si le produit n'est pas compté aux deux dates
  statut: StatutConso; // incohérent = consommation négative (réception oubliée ou erreur de comptage)
}

/** Somme des quantités reçues par produit, strictement après `apres` et jusqu'à `jusqua` inclus */
export function achatsEntre(receptions: ReceptionStock[], apres: string, jusqua: string): Map<string, number> {
  const tApres = Date.parse(apres);
  const tJusqua = Date.parse(jusqua);
  const res = new Map<string, number>();
  for (const r of receptions) {
    const t = Date.parse(r.recu_le);
    if (t <= tApres || t > tJusqua) continue;
    for (const l of r.lignes) res.set(l.produit_id, (res.get(l.produit_id) ?? 0) + Number(l.quantite));
  }
  return res;
}

/** Consommation par produit entre deux inventaires */
export function consommationPeriode(
  debut: InventaireStock,
  fin: InventaireStock,
  receptions: ReceptionStock[],
  produitIds: string[],
): Map<string, LigneConso> {
  const qDebut = new Map(debut.lignes.map((l) => [l.produit_id, Number(l.quantite)]));
  const qFin = new Map(fin.lignes.map((l) => [l.produit_id, Number(l.quantite)]));
  const achats = achatsEntre(receptions, debut.compte_le, fin.compte_le);
  const res = new Map<string, LigneConso>();
  for (const id of produitIds) {
    const stockDebut = qDebut.get(id) ?? null;
    const stockFin = qFin.get(id) ?? null;
    const a = achats.get(id) ?? 0;
    if (stockDebut === null || stockFin === null) {
      res.set(id, { stockDebut, achats: a, stockFin, consommation: null, statut: 'non_compte' });
      continue;
    }
    const consommation = arrondi(stockDebut + a - stockFin);
    res.set(id, { stockDebut, achats: a, stockFin, consommation, statut: consommation < 0 ? 'incoherent' : 'ok' });
  }
  return res;
}

export interface StockActuel {
  dernierComptage: number | null;
  compteLe: string | null;
  achatsDepuis: number;
  stock: number | null; // dernier comptage + réceptions arrivées depuis
}

/** Stock estimé maintenant : dernier comptage de chaque produit + réceptions arrivées après ce comptage */
export function stockActuel(
  inventaires: InventaireStock[],
  receptions: ReceptionStock[],
  produitIds: string[],
  maintenant = new Date().toISOString(),
): Map<string, StockActuel> {
  const comptages = dernierComptageParProduit(inventaires);
  const res = new Map<string, StockActuel>();
  for (const id of produitIds) {
    const c = comptages.get(id);
    if (!c) {
      res.set(id, { dernierComptage: null, compteLe: null, achatsDepuis: 0, stock: null });
      continue;
    }
    const achatsDepuis = achatsEntre(receptions, c.compte_le, maintenant).get(id) ?? 0;
    res.set(id, { dernierComptage: c.quantite, compteLe: c.compte_le, achatsDepuis, stock: arrondi(c.quantite + achatsDepuis) });
  }
  return res;
}

export interface Suggestion {
  moyenneParMatch: number | null;
  besoin: number | null; // moyenne × matchs prévus + stock de sécurité
  commande: number | null; // quantité à commander, arrondie au supérieur, ≥ 0
}

export function suggererCommande(p: {
  consommation: number | null;
  matchsPeriode: number;
  matchsPrevus: number;
  stockSecurite: number;
  stock: number | null;
}): Suggestion {
  if (p.consommation === null || p.consommation < 0 || p.matchsPeriode <= 0 || p.stock === null) {
    return { moyenneParMatch: null, besoin: null, commande: null };
  }
  const moyenneParMatch = arrondi(p.consommation / p.matchsPeriode);
  const besoin = arrondi(moyenneParMatch * p.matchsPrevus + p.stockSecurite);
  const commande = Math.max(0, Math.ceil(besoin - p.stock - 1e-9));
  return { moyenneParMatch, besoin, commande };
}

/** Matchs du calendrier dont la date est comprise entre deux dates (AAAA-MM-JJ, bornes incluses) */
export function matchsEntre(
  calendrier: { date_weekend: string; nb_matchs_domicile: number }[],
  du: string,
  au: string,
): number {
  return calendrier
    .filter((c) => c.date_weekend >= du && c.date_weekend <= au)
    .reduce((s, c) => s + c.nb_matchs_domicile, 0);
}

const arrondi = (n: number) => Math.round(n * 100) / 100;
