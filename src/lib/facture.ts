// Lecture de facture par photo : préparation de l'image et appel à l'Edge Function.
import { supabase } from './supabase';
import type { LigneLue } from '../../supabase/functions/_shared/facture';

export type { LigneLue };

export interface FactureLue {
  fournisseur: string | null;
  date_facture: string | null; // AAAA-MM-JJ
  lignes: LigneLue[];
}

const COTE_MAX = 1568; // au-delà, l'API réduit de toute façon l'image

/** Redimensionne et recompresse la photo en JPEG pour un envoi léger (réseau faible) */
export async function preparerImage(fichier: File): Promise<{ image: string; media_type: 'image/jpeg' }> {
  const bitmap = await createImageBitmap(fichier);
  const echelle = Math.min(1, COTE_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * echelle);
  canvas.height = Math.round(bitmap.height * echelle);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  return { image: dataUrl.slice(dataUrl.indexOf(',') + 1), media_type: 'image/jpeg' };
}

/** La fonction est-elle disponible (déployée et clé API configurée) ? Ne coûte rien. */
export async function lectureFactureActive(): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke<{ actif: boolean }>('lire-facture', {
      body: { action: 'etat' },
    });
    return !error && data?.actif === true;
  } catch {
    return false;
  }
}

/** Envoie la photo et renvoie les lignes proposées (lève une erreur lisible sinon) */
export async function lireFacture(fichier: File): Promise<FactureLue> {
  const corps = await preparerImage(fichier);
  const { data, error } = await supabase.functions.invoke<FactureLue & { erreur?: string }>('lire-facture', {
    body: corps,
  });
  if (error) {
    // le message utile est dans le corps de la réponse d'erreur
    const ctx = (error as { context?: Response }).context;
    let message = error.message;
    try {
      const json = ctx ? await ctx.json() : null;
      if (json?.erreur) message = json.erreur;
    } catch {
      // corps illisible : on garde le message générique
    }
    throw new Error(message);
  }
  if (!data || data.erreur) throw new Error(data?.erreur ?? 'Réponse vide');
  return data;
}

/** Additionne les lignes reconnues par produit (une facture peut citer deux fois le même article) */
export function quantitesParProduit(lignes: Pick<LigneLue, 'produit_id' | 'quantite'>[]): Record<string, number> {
  const total: Record<string, number> = {};
  for (const l of lignes) {
    if (!l.produit_id || !(l.quantite > 0)) continue;
    total[l.produit_id] = Math.round(((total[l.produit_id] ?? 0) + l.quantite) * 100) / 100;
  }
  return total;
}
