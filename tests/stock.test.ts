import { describe, expect, it } from 'vitest';
import { dernierComptageParProduit } from '../src/lib/stock';

describe('dernierComptageParProduit', () => {
  it('garde le comptage le plus récent par produit, quel que soit l’ordre reçu', () => {
    const res = dernierComptageParProduit([
      { compte_le: '2026-12-13T18:00:00Z', lignes: [{ produit_id: 'coca', quantite: 10 }] },
      { compte_le: '2026-12-12T08:00:00Z', lignes: [{ produit_id: 'coca', quantite: 40 }, { produit_id: 'chips', quantite: 5 }] },
    ]);
    expect(res.get('coca')).toEqual({ quantite: 10, compte_le: '2026-12-13T18:00:00Z' });
    // Chips non recompté au dernier inventaire : on garde l'ancien comptage
    expect(res.get('chips')).toEqual({ quantite: 5, compte_le: '2026-12-12T08:00:00Z' });
  });

  it('renvoie une carte vide sans inventaire', () => {
    expect(dernierComptageParProduit([]).size).toBe(0);
  });
});
