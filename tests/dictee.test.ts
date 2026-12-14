import { describe, expect, it } from 'vitest';
import { analyserDictee, extrairePaires, motsVersNombre, trouverProduit } from '../src/lib/dictee';

const produits = [
  { id: 'coca', nom: 'Coca-Cola 33 cl', alias: ['coca', 'coca cola'] },
  { id: 'zero', nom: 'Coca-Cola Zéro 33 cl', alias: ['coca zero', 'zero'] },
  { id: 'bueno', nom: 'Kinder Bueno', alias: ['kinder bueno', 'bueno'] },
  { id: 'cafe', nom: 'Café', alias: ['cafe', 'expresso'] },
  { id: 'chips', nom: 'Chips', alias: ['chips'] },
  { id: 'eau', nom: 'Eau 50 cl', alias: ['eau'] },
];

describe('motsVersNombre', () => {
  it('convertit les nombres français courants', () => {
    expect(motsVersNombre(['douze'])).toBe(12);
    expect(motsVersNombre(['vingt', 'quatre'])).toBe(24);
    expect(motsVersNombre(['vingt', 'et', 'un'])).toBe(21);
    expect(motsVersNombre(['soixante', 'dix', 'sept'])).toBe(77);
    expect(motsVersNombre(['quatre', 'vingt', 'dix'])).toBe(90);
    expect(motsVersNombre(['cent', 'vingt'])).toBe(120);
    expect(motsVersNombre(['deux', 'cents'])).toBe(200);
  });
});

describe('extrairePaires', () => {
  it('lit « nom nombre » avec ou sans virgules', () => {
    expect(extrairePaires('Coca 24, Kinder Bueno 12')).toEqual([
      { nom: 'coca', quantite: 24 },
      { nom: 'kinder bueno', quantite: 12 },
    ]);
    expect(extrairePaires('coca 24 kinder bueno 12 chips 0')).toEqual([
      { nom: 'coca', quantite: 24 },
      { nom: 'kinder bueno', quantite: 12 },
      { nom: 'chips', quantite: 0 },
    ]);
  });

  it('lit « nombre nom »', () => {
    expect(extrairePaires('24 coca et 12 kinder bueno')).toEqual([
      { nom: 'coca', quantite: 24 },
      { nom: 'kinder bueno', quantite: 12 },
    ]);
  });

  it('lit les nombres en lettres', () => {
    expect(extrairePaires('café vingt et un, eau trente')).toEqual([
      { nom: 'cafe', quantite: 21 },
      { nom: 'eau', quantite: 30 },
    ]);
  });
});

describe('trouverProduit', () => {
  it('distingue Coca et Coca Zéro', () => {
    expect(trouverProduit('coca', produits)?.produit.id).toBe('coca');
    expect(trouverProduit('coca zero', produits)?.produit.id).toBe('zero');
  });
  it('tolère une petite faute', () => {
    expect(trouverProduit('kinder buenos', produits)?.produit.id).toBe('bueno');
  });
  it('refuse un produit inconnu', () => {
    expect(trouverProduit('pizza', produits)).toBeNull();
  });
});

describe('analyserDictee', () => {
  it('remplit les quantités et isole le non reconnu', () => {
    const r = analyserDictee('Coca 24, Kinder Bueno 12, pizza 3, chips', produits);
    expect(r.correspondances.map((c) => [c.produitId, c.quantite])).toEqual([
      ['coca', 24],
      ['bueno', 12],
    ]);
    expect(r.nonReconnus).toEqual(['pizza 3', 'chips']);
  });
  it('garde la dernière valeur si un produit est répété', () => {
    const r = analyserDictee('coca 10 coca 12', produits);
    expect(r.correspondances).toHaveLength(1);
    expect(r.correspondances[0]?.quantite).toBe(12);
  });
});
