import { supabase, estErreurReseau } from './supabase';
import type { Catalogue, Profil, Role } from './types';

const CLE_PROFIL = 'crbc66.profil';
const CLE_CATALOGUE = 'crbc66.catalogue';

/**
 * Récupère le profil de l'utilisateur connecté.
 * Hors ligne : utilise la dernière copie locale (la session Supabase reste stockée sur le téléphone).
 */
export async function chargerProfil(): Promise<Profil | null> {
  const { data: sess } = await supabase.auth.getSession();
  const user = sess.session?.user;
  if (!user) {
    localStorage.removeItem(CLE_PROFIL);
    return null;
  }
  try {
    const { data, error } = await supabase
      .from('profils')
      .select('id, prenom, role, actif')
      .eq('id', user.id)
      .single();
    if (error) throw error;
    localStorage.setItem(CLE_PROFIL, JSON.stringify(data));
    return data as Profil;
  } catch (err) {
    if (estErreurReseau(err)) {
      const cache = localStorage.getItem(CLE_PROFIL);
      const profil = cache ? (JSON.parse(cache) as Profil) : null;
      return profil && profil.id === user.id ? profil : null;
    }
    throw err;
  }
}

/**
 * Garde de page : redirige vers la connexion si besoin.
 * Ne protège que l'affichage : les données sont protégées par le RLS.
 */
export async function exigerRole(roles: Role[]): Promise<Profil> {
  const profil = await chargerProfil();
  if (!profil) {
    location.replace(`/connexion/?retour=${encodeURIComponent(location.pathname)}`);
    throw new Error('Non connecté');
  }
  if (!profil.actif) {
    location.replace('/connexion/?inactif=1');
    throw new Error('Compte inactif');
  }
  if (!roles.includes(profil.role)) {
    location.replace('/');
    throw new Error('Rôle insuffisant');
  }
  document.querySelectorAll<HTMLElement>('[data-prenom]').forEach((el) => {
    el.textContent = profil.prenom;
  });
  document.querySelectorAll<HTMLElement>('[data-admin-only]').forEach((el) => {
    el.hidden = profil.role !== 'admin';
  });
  return profil;
}

export async function deconnexion(): Promise<void> {
  await supabase.auth.signOut();
  localStorage.removeItem(CLE_PROFIL);
  location.replace('/connexion/');
}

/** Catalogue actif (familles, produits, lieux) avec repli sur la copie locale hors ligne */
export async function chargerCatalogue(inclureInactifs = false): Promise<{ catalogue: Catalogue; horsLigne: boolean }> {
  try {
    let reqProduits = supabase
      .from('produits')
      .select('id, famille_id, nom, alias, unite, prix_achat, prix_vente, stock_securite, valorisable_don, actif, ordre')
      .order('ordre')
      .order('nom');
    if (!inclureInactifs) reqProduits = reqProduits.eq('actif', true);
    const [familles, produits, lieux] = await Promise.all([
      supabase.from('familles').select('id, code, libelle, ordre').order('ordre'),
      reqProduits,
      supabase.from('lieux').select('id, nom, actif').eq('actif', true).order('nom'),
    ]);
    const erreur = familles.error ?? produits.error ?? lieux.error;
    if (erreur) throw erreur;
    const catalogue: Catalogue = {
      familles: familles.data ?? [],
      produits: (produits.data ?? []).map((p) => ({
        ...p,
        prix_achat: Number(p.prix_achat),
        prix_vente: Number(p.prix_vente),
        stock_securite: Number(p.stock_securite),
      })),
      lieux: lieux.data ?? [],
    };
    if (!inclureInactifs) localStorage.setItem(CLE_CATALOGUE, JSON.stringify(catalogue));
    return { catalogue, horsLigne: false };
  } catch (err) {
    const cache = localStorage.getItem(CLE_CATALOGUE);
    if (estErreurReseau(err) && cache && !inclureInactifs) {
      return { catalogue: JSON.parse(cache) as Catalogue, horsLigne: true };
    }
    throw err;
  }
}
