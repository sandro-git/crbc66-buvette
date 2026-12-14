// Fonctions pures partagées par l'Edge Function « lire-facture » et les tests Vitest.
// Aucun import Deno ici, pour rester testable côté Node.

export interface ProduitCatalogue {
  id: string;
  nom: string;
  alias: string[];
  unite: string;
}

export type Confiance = 'haute' | 'moyenne' | 'basse';

/** Ligne telle que renvoyée par le modèle (codes courts P1, P2…) */
export interface LigneBrute {
  libelle: string;
  code_produit: string | null;
  quantite: number;
  prix_unitaire: number | null;
  confiance: Confiance;
  remarque: string | null;
}

/** Ligne renvoyée au navigateur (identifiants réels du catalogue) */
export interface LigneLue {
  libelle: string;
  produit_id: string | null;
  quantite: number;
  prix_unitaire: number | null; // € TTC payés pour une unité du catalogue
  confiance: Confiance;
  remarque: string | null;
}

/**
 * Catalogue compact pour le modèle : codes courts au lieu des UUID
 * (moins de tokens, et un code inventé est facile à rejeter).
 */
export function catalogueCompact(produits: ProduitCatalogue[]): { texte: string; codes: Map<string, string> } {
  const codes = new Map<string, string>();
  const lignes = produits.map((p, i) => {
    const code = `P${i + 1}`;
    codes.set(code, p.id);
    const alias = p.alias.filter((a) => a.trim()).join(', ');
    return `${code} | ${p.nom} | unité : ${p.unite}${alias ? ` | aussi appelé : ${alias}` : ''}`;
  });
  return { texte: lignes.join('\n'), codes };
}

/** Remplace les codes par les identifiants, écarte les valeurs aberrantes */
export function normaliserLignes(brutes: LigneBrute[], codes: Map<string, string>): LigneLue[] {
  return brutes
    .map((l) => {
      const q = Number(l.quantite);
      const prix = Number(l.prix_unitaire);
      return {
        libelle: String(l.libelle ?? '').slice(0, 200),
        produit_id: l.code_produit ? (codes.get(l.code_produit.trim().toUpperCase()) ?? null) : null,
        quantite: Number.isFinite(q) && q > 0 && q < 100000 ? Math.round(q * 100) / 100 : 0,
        prix_unitaire: l.prix_unitaire !== null && Number.isFinite(prix) && prix > 0 && prix < 10000 ? Math.round(prix * 100) / 100 : null,
        confiance: (['haute', 'moyenne', 'basse'] as const).includes(l.confiance) ? l.confiance : 'basse',
        remarque: l.remarque ? String(l.remarque).slice(0, 300) : null,
      };
    })
    .filter((l) => l.libelle || l.produit_id);
}

/** Date AAAA-MM-JJ plausible (pas dans le futur, pas avant 2020), sinon null */
export function normaliserDate(valeur: string | null | undefined, aujourdhui = new Date()): string | null {
  if (!valeur || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return null;
  const d = new Date(`${valeur}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valeur) return null;
  const demain = new Date(aujourdhui.getTime() + 24 * 3600 * 1000);
  if (d > demain || d.getUTCFullYear() < 2020) return null;
  return valeur;
}
