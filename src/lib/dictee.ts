// Analyse d'un texte dicté du type « Coca 24, Kinder Bueno 12 » ou « 24 coca et 12 bueno ».
// Fonctions pures (testées dans tests/dictee.test.ts), sans accès au DOM ni au réseau.

export interface ProduitDictable {
  id: string;
  nom: string;
  alias: string[];
}

export interface Correspondance {
  produitId: string;
  quantite: number;
  texte: string; // segment reconnu, pour affichage
  score: number; // 0 à 1
}

export interface ResultatAnalyse {
  correspondances: Correspondance[];
  nonReconnus: string[];
}

const UNITES: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
  cent: 100, cents: 100,
};

/** Minuscules, sans accents, ponctuation simplifiée */
export function normaliser(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2') // 2,5 -> 2.5
    .replace(/[^a-z0-9.,\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const estChiffres = (t: string) => /^\d+(\.\d+)?$/.test(t);
const estMotNombre = (t: string) => t in UNITES;

/** Convertit une suite de mots-nombres français en entier (« quatre vingt dix sept » -> 97) */
export function motsVersNombre(mots: string[]): number | null {
  let total = 0;
  let courant = 0;
  let precedent = '';
  for (const m of mots) {
    if (m === 'et') continue;
    const v = UNITES[m];
    if (v === undefined) return null;
    if (v === 100) {
      courant = (courant || 1) * 100;
      total += courant;
      courant = 0;
    } else if (v === 20 && precedent === 'quatre') {
      courant = courant - 4 + 80; // quatre-vingt
    } else {
      courant += v;
    }
    precedent = m;
  }
  return total + courant;
}

interface Jeton {
  type: 'nombre' | 'mot' | 'separateur';
  valeur: string;
  nombre?: number;
}

/** Découpe le texte en jetons : nombres (chiffres ou mots), mots, séparateurs */
function jetonner(texte: string): Jeton[] {
  const brut = normaliser(texte).replace(/,/g, ' , ').split(' ').filter(Boolean);
  const jetons: Jeton[] = [];
  let i = 0;
  while (i < brut.length) {
    const t = brut[i]!;
    if (t === ',') {
      jetons.push({ type: 'separateur', valeur: t });
      i++;
    } else if (estChiffres(t)) {
      jetons.push({ type: 'nombre', valeur: t, nombre: Number(t) });
      i++;
    } else if (estMotNombre(t)) {
      // Regroupe les mots-nombres consécutifs (« et » autorisé entre deux mots-nombres)
      const groupe: string[] = [t];
      let j = i + 1;
      while (j < brut.length) {
        const s = brut[j]!;
        if (estMotNombre(s)) groupe.push(s);
        else if (s === 'et' && j + 1 < brut.length && estMotNombre(brut[j + 1]!)) groupe.push(s);
        else break;
        j++;
      }
      jetons.push({ type: 'nombre', valeur: groupe.join(' '), nombre: motsVersNombre(groupe) ?? 0 });
      i = j;
    } else if (t === 'et') {
      jetons.push({ type: 'separateur', valeur: t });
      i++;
    } else {
      jetons.push({ type: 'mot', valeur: t });
      i++;
    }
  }
  return jetons;
}

/** Paires (nom, quantité) selon l'ordre détecté : « nom nombre » ou « nombre nom » */
export function extrairePaires(texte: string): { nom: string; quantite: number | null }[] {
  const jetons = jetonner(texte);
  const premier = jetons.find((j) => j.type !== 'separateur');
  const nombreDabord = premier?.type === 'nombre';
  const paires: { nom: string; quantite: number | null }[] = [];
  let mots: string[] = [];
  let nombre: number | null = null;

  const emettre = () => {
    if (mots.length) paires.push({ nom: mots.join(' '), quantite: nombre });
    mots = [];
    nombre = null;
  };

  for (const j of jetons) {
    if (j.type === 'separateur') {
      emettre();
    } else if (j.type === 'mot') {
      // Mode « nombre nom » : un nouveau nombre clôt la paire précédente (traité ci-dessous)
      mots.push(j.valeur);
    } else if (nombreDabord) {
      if (mots.length) emettre();
      nombre = j.nombre ?? null;
    } else {
      nombre = j.nombre ?? null;
      emettre();
    }
  }
  emettre();
  return paires;
}

/** Bigrammes de caractères pour la similarité de Dice */
function bigrammes(s: string): string[] {
  const t = s.replace(/\s+/g, ' ');
  const res: string[] = [];
  for (let i = 0; i < t.length - 1; i++) res.push(t.slice(i, i + 2));
  return res;
}

export function similarite(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const ba = bigrammes(a);
  const bb = bigrammes(b);
  const restants = [...bb];
  let communs = 0;
  for (const g of ba) {
    const idx = restants.indexOf(g);
    if (idx >= 0) {
      communs++;
      restants.splice(idx, 1);
    }
  }
  return (2 * communs) / (ba.length + bb.length);
}

/** Meilleur produit pour un nom dicté (nom complet ou alias), avec seuil */
export function trouverProduit(nom: string, produits: ProduitDictable[], seuil = 0.6) {
  const cible = normaliser(nom);
  let meilleur: { produit: ProduitDictable; score: number } | null = null;
  for (const p of produits) {
    for (const libelle of [p.nom, ...p.alias]) {
      const n = normaliser(libelle);
      let score = similarite(cible, n);
      // Bonus si l'un contient l'autre en mot entier (« coca » dans « coca cola 33 cl »)
      if (score < 1 && (` ${n} `.includes(` ${cible} `) || ` ${cible} `.includes(` ${n} `))) {
        score = Math.max(score, 0.8);
      }
      if (!meilleur || score > meilleur.score) meilleur = { produit: p, score };
    }
  }
  return meilleur && meilleur.score >= seuil ? meilleur : null;
}

export function analyserDictee(texte: string, produits: ProduitDictable[]): ResultatAnalyse {
  const correspondances: Correspondance[] = [];
  const nonReconnus: string[] = [];
  for (const { nom, quantite } of extrairePaires(texte)) {
    const trouve = quantite === null ? null : trouverProduit(nom, produits);
    if (trouve && quantite !== null) {
      // Si un produit est dicté deux fois, la dernière valeur l'emporte
      const existant = correspondances.findIndex((c) => c.produitId === trouve.produit.id);
      const c = { produitId: trouve.produit.id, quantite, texte: `${nom} ${quantite}`, score: trouve.score };
      if (existant >= 0) correspondances[existant] = c;
      else correspondances.push(c);
    } else {
      nonReconnus.push(quantite === null ? nom : `${nom} ${quantite}`);
    }
  }
  return { correspondances, nonReconnus };
}
