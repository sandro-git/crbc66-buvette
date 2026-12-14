import { supabase, estErreurReseau } from './supabase';
import type { InventaireEnAttente } from './types';

// File d'attente locale (IndexedDB) : chaque inventaire y est écrit AVANT l'envoi,
// puis retiré seulement quand le serveur a confirmé. Rien n'est perdu si le réseau coupe.

const BASE = 'crbc66-buvette';
const MAGASIN = 'inventaires_en_attente';
const EVENEMENT = 'file-attente:maj';

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(BASE, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(MAGASIN, { keyPath: 'client_uuid' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await ouvrir();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(MAGASIN, mode);
    const req = action(tx.objectStore(MAGASIN));
    tx.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export const listerEnAttente = (): Promise<InventaireEnAttente[]> =>
  transaction('readonly', (s) => s.getAll() as IDBRequest<InventaireEnAttente[]>);

async function enregistrerLocal(item: InventaireEnAttente): Promise<void> {
  await transaction('readwrite', (s) => s.put(item));
  window.dispatchEvent(new CustomEvent(EVENEMENT));
}

async function retirerLocal(clientUuid: string): Promise<void> {
  await transaction('readwrite', (s) => s.delete(clientUuid));
  window.dispatchEvent(new CustomEvent(EVENEMENT));
}

export function surMiseAJour(callback: () => void): void {
  window.addEventListener(EVENEMENT, callback);
}

export type ResultatEnvoi = 'envoye' | 'en_attente' | 'erreur';

async function envoyer(item: InventaireEnAttente): Promise<ResultatEnvoi> {
  try {
    const { error } = await supabase.rpc('enregistrer_inventaire', {
      p_client_uuid: item.client_uuid,
      p_lieu_id: item.lieu_id,
      p_lignes: item.lignes,
      p_compte_le: item.compte_le,
      p_texte_dicte: item.texte_dicte,
      p_note: item.note,
    });
    if (error) throw error;
    await retirerLocal(item.client_uuid);
    return 'envoye';
  } catch (err) {
    const reseau = estErreurReseau(err);
    await enregistrerLocal({
      ...item,
      tentatives: item.tentatives + 1,
      derniere_erreur: reseau ? null : String((err as { message?: string })?.message ?? err),
    });
    return reseau ? 'en_attente' : 'erreur';
  }
}

/** Ajoute un inventaire à la file puis tente l'envoi immédiat */
export async function soumettreInventaire(
  item: Omit<InventaireEnAttente, 'client_uuid' | 'tentatives' | 'derniere_erreur'>,
): Promise<ResultatEnvoi> {
  const complet: InventaireEnAttente = {
    ...item,
    client_uuid: crypto.randomUUID(),
    tentatives: 0,
    derniere_erreur: null,
  };
  await enregistrerLocal(complet);
  return envoyer(complet);
}

let envoiEnCours = false;

/** Renvoie tout ce qui attend. Sans effet si déjà en cours ou hors ligne. */
export async function viderFile(): Promise<{ envoyes: number; restants: number }> {
  if (envoiEnCours || !navigator.onLine) {
    return { envoyes: 0, restants: (await listerEnAttente()).length };
  }
  envoiEnCours = true;
  let envoyes = 0;
  try {
    for (const item of await listerEnAttente()) {
      if ((await envoyer(item)) === 'envoye') envoyes++;
    }
  } finally {
    envoiEnCours = false;
  }
  return { envoyes, restants: (await listerEnAttente()).length };
}

export async function supprimerEnAttente(clientUuid: string): Promise<void> {
  await retirerLocal(clientUuid);
}

/** Relances automatiques : retour du réseau, retour sur l'app, toutes les 30 s */
export function demarrerRelances(): void {
  const relancer = () => void viderFile();
  window.addEventListener('online', relancer);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') relancer();
  });
  setInterval(relancer, 30_000);
  relancer();
}
