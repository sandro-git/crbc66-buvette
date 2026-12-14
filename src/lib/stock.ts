// Calculs de stock à partir des inventaires. Fonctions pures, testées dans tests/stock.test.ts.

export interface InventaireStock {
  compte_le: string; // ISO
  lignes: { produit_id: string; quantite: number }[];
}

export interface DernierComptage {
  quantite: number;
  compte_le: string;
}

/**
 * Dernière quantité comptée pour chaque produit, tous inventaires confondus.
 * Un produit absent du dernier inventaire garde la valeur de son comptage précédent.
 */
export function dernierComptageParProduit(inventaires: InventaireStock[]): Map<string, DernierComptage> {
  const res = new Map<string, DernierComptage>();
  const tries = [...inventaires].sort((a, b) => a.compte_le.localeCompare(b.compte_le));
  for (const inv of tries) {
    for (const l of inv.lignes) {
      res.set(l.produit_id, { quantite: Number(l.quantite), compte_le: inv.compte_le });
    }
  }
  return res;
}
