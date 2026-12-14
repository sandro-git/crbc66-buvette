import { describe, expect, it } from 'vitest';
import { catalogueCompact, normaliserDate, normaliserLignes } from '../supabase/functions/_shared/facture';
import { quantitesParProduit } from '../src/lib/facture';

const produits = [
  { id: 'uuid-coca', nom: 'Coca-Cola 33 cl', alias: ['coca'], unite: 'canette' },
  { id: 'uuid-eau', nom: 'Eau 50 cl', alias: [], unite: 'bouteille' },
];

describe('catalogueCompact', () => {
  it('remplace les UUID par des codes courts', () => {
    const { texte, codes } = catalogueCompact(produits);
    expect(texte).toContain('P1 | Coca-Cola 33 cl | unité : canette | aussi appelé : coca');
    expect(texte).toContain('P2 | Eau 50 cl | unité : bouteille');
    expect(texte).not.toContain('uuid-');
    expect(codes.get('P2')).toBe('uuid-eau');
  });
});

describe('normaliserLignes', () => {
  const { codes } = catalogueCompact(produits);
  it('traduit les codes et rejette les codes inventés', () => {
    const lignes = normaliserLignes(
      [
        { libelle: 'COCA 24X33', code_produit: 'p1', quantite: 48, prix_unitaire: 0.4567, confiance: 'haute', remarque: null },
        { libelle: 'CHIPS', code_produit: 'P99', quantite: 3, prix_unitaire: null, confiance: 'moyenne', remarque: null },
      ],
      codes,
    );
    expect(lignes[0]).toMatchObject({ produit_id: 'uuid-coca', quantite: 48, prix_unitaire: 0.46 });
    expect(lignes[1]!.produit_id).toBeNull();
  });
  it('met à zéro les quantités aberrantes', () => {
    const [l] = normaliserLignes([{ libelle: 'X', code_produit: 'P2', quantite: -4, prix_unitaire: -2, confiance: 'haute', remarque: null }], codes);
    expect(l!.quantite).toBe(0);
    expect(l!.prix_unitaire).toBeNull();
  });
});

describe('normaliserDate', () => {
  const ref = new Date('2026-12-14T10:00:00Z');
  it('accepte une date valide', () => expect(normaliserDate('2026-12-12', ref)).toBe('2026-12-12'));
  it('refuse le futur, les dates impossibles et les formats libres', () => {
    expect(normaliserDate('2027-01-10', ref)).toBeNull();
    expect(normaliserDate('2026-02-30', ref)).toBeNull();
    expect(normaliserDate('12/12/2026', ref)).toBeNull();
    expect(normaliserDate(null, ref)).toBeNull();
  });
});

describe('quantitesParProduit', () => {
  it('additionne par produit et ignore les lignes non rapprochées', () => {
    expect(
      quantitesParProduit([
        { produit_id: 'a', quantite: 24 },
        { produit_id: 'a', quantite: 24 },
        { produit_id: null, quantite: 5 },
        { produit_id: 'b', quantite: 0 },
      ]),
    ).toEqual({ a: 48 });
  });
});
