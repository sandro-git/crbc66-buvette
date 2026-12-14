import { describe, expect, it } from 'vitest';
import { achatsEntre, consommationPeriode, matchsEntre, stockActuel, suggererCommande } from '../src/lib/commande';

const debut = { compte_le: '2026-12-05T09:00:00Z', lignes: [{ produit_id: 'coca', quantite: 30 }, { produit_id: 'chips', quantite: 10 }] };
const fin = { compte_le: '2026-12-13T19:00:00Z', lignes: [{ produit_id: 'coca', quantite: 12 }, { produit_id: 'chips', quantite: 14 }] };
const receptions = [
  { recu_le: '2026-12-04T10:00:00Z', lignes: [{ produit_id: 'coca', quantite: 100 }] }, // avant la période
  { recu_le: '2026-12-10T10:00:00Z', lignes: [{ produit_id: 'coca', quantite: 24 }] },
  { recu_le: '2026-12-13T19:00:00Z', lignes: [{ produit_id: 'coca', quantite: 6 }] }, // à l'instant du comptage final : inclus
  { recu_le: '2026-12-14T10:00:00Z', lignes: [{ produit_id: 'coca', quantite: 48 }] }, // après la période
];

describe('achatsEntre', () => {
  it('exclut la borne de début et inclut la borne de fin', () => {
    expect(achatsEntre(receptions, debut.compte_le, fin.compte_le).get('coca')).toBe(30);
  });
});

describe('consommationPeriode', () => {
  const res = consommationPeriode(debut, fin, receptions, ['coca', 'chips', 'eau']);
  it('calcule stock début + achats − stock fin', () => {
    expect(res.get('coca')).toEqual({ stockDebut: 30, achats: 30, stockFin: 12, consommation: 48, statut: 'ok' });
  });
  it('signale une consommation négative', () => {
    expect(res.get('chips')?.statut).toBe('incoherent');
    expect(res.get('chips')?.consommation).toBe(-4);
  });
  it('signale un produit non compté', () => {
    expect(res.get('eau')?.statut).toBe('non_compte');
    expect(res.get('eau')?.consommation).toBeNull();
  });
});

describe('stockActuel', () => {
  it('ajoute les réceptions arrivées après le dernier comptage', () => {
    const res = stockActuel([debut, fin], receptions, ['coca', 'eau'], '2026-12-15T00:00:00Z');
    expect(res.get('coca')).toEqual({ dernierComptage: 12, compteLe: fin.compte_le, achatsDepuis: 48, stock: 60 });
    expect(res.get('eau')?.stock).toBeNull();
  });
});

describe('suggererCommande', () => {
  it('applique la règle et arrondit au supérieur', () => {
    // 48 consommés sur 4 matchs = 12/match ; 3 matchs prévus + 10 de sécurité = 46 ; stock 20 -> 26
    expect(suggererCommande({ consommation: 48, matchsPeriode: 4, matchsPrevus: 3, stockSecurite: 10, stock: 20 })).toEqual({
      moyenneParMatch: 12,
      besoin: 46,
      commande: 26,
    });
    expect(suggererCommande({ consommation: 10, matchsPeriode: 3, matchsPrevus: 2, stockSecurite: 0, stock: 0 }).commande).toBe(7);
  });
  it('ne commande jamais une quantité négative', () => {
    expect(suggererCommande({ consommation: 10, matchsPeriode: 2, matchsPrevus: 1, stockSecurite: 0, stock: 50 }).commande).toBe(0);
  });
  it('ne suggère rien sans donnée fiable', () => {
    expect(suggererCommande({ consommation: null, matchsPeriode: 2, matchsPrevus: 1, stockSecurite: 0, stock: 5 }).commande).toBeNull();
    expect(suggererCommande({ consommation: 10, matchsPeriode: 0, matchsPrevus: 1, stockSecurite: 0, stock: 5 }).commande).toBeNull();
    expect(suggererCommande({ consommation: -3, matchsPeriode: 2, matchsPrevus: 1, stockSecurite: 0, stock: 5 }).commande).toBeNull();
  });
});

describe('matchsEntre', () => {
  it('additionne les matchs des week-ends inclus', () => {
    const cal = [
      { date_weekend: '2026-11-28', nb_matchs_domicile: 2 },
      { date_weekend: '2026-12-06', nb_matchs_domicile: 3 },
      { date_weekend: '2026-12-13', nb_matchs_domicile: 1 },
    ];
    expect(matchsEntre(cal, '2026-12-05', '2026-12-13')).toBe(4);
  });
});
