import { supabase, estErreurReseau } from './supabase';
import type { EnAttente, InventaireEnAttente, ReceptionEnAttente } from './types';

// File d'attente locale (IndexedDB) : chaque saisie (inventaire, réception) y est écrite AVANT l'envoi,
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

export const listerEnAttente = (): Promise<EnAttente[]> =>
  transaction('readonly', (s) => s.getAll() as IDBRequest<EnAttente[]>);

async function enregistrerLocal(item: EnAttente): Promise<void> {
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

/** Appel RPC correspondant au type de saisie */
function appelRpc(item: EnAttente) {
  if (item.type === 'reception') {
    return supabase.rpc('enregistrer_reception', {
      p_client_uuid: item.client_uuid,
      p_lieu_id: item.lieu_id,
      p_lignes: item.lignes,
      p_recu_le: item.recu_le,
      p_fournisseur: item.fournisseur,
      p_note: item.note,
    });
  }
  return supabase.rpc('enregistrer_inventaire', {
    p_client_uuid: item.client_uuid,
    p_lieu_id: item.lieu_id,
    p_lignes: item.lignes,
    p_compte_le: item.compte_le,
    p_texte_dicte: item.texte_dicte,
    p_note: item.note,
  });
}

async function envoyer(item: EnAttente): Promise<ResultatEnvoi> {
  try {
    const { error } = await appelRpc(item);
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

async function soumettre(item: EnAttente): Promise<ResultatEnvoi> {
  await enregistrerLocal(item);
  return envoyer(item);
}

type Nouveau<T> = Omit<T, 'client_uuid' | 'tentatives' | 'derniere_erreur' | 'type'>;
const champsInitiaux = () => ({ client_uuid: crypto.randomUUID(), tentatives: 0, derniere_erreur: null });

/** Ajoute un inventaire à la file puis tente l'envoi immédiat */
export const soumettreInventaire = (item: Nouveau<InventaireEnAttente>): Promise<ResultatEnvoi> =>
  soumettre({ ...item, ...champsInitiaux(), type: 'inventaire' });

/** Ajoute une réception à la file puis tente l'envoi immédiat */
export const soumettreReception = (item: Nouveau<ReceptionEnAttente>): Promise<ResultatEnvoi> =>
  soumettre({ ...item, ...champsInitiaux(), type: 'reception' });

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
