# CLAUDE.md — Buvette CRBC66

Outil de gestion de la buvette du CRBC66 (club de basket féminin associatif, Canet-en-Roussillon).
Remplace papier + Excel. Développé et maintenu par une seule personne : rester simple et gratuit.

## Règles de travail

- Interface et commentaires de code en **français**, commentaires modérés (logique des blocs).
- Code complet et fonctionnel à chaque étape, jamais d'extraits partiels.
- Avant d'ajouter une dépendance : vérifier version, compatibilité et coût. Signaler tout risque (sécurité, coût, dette).
- Exports en **CSV** (séparateur `;`, BOM UTF-8), ouvrables dans Google Sheets. Jamais de `.xlsx`.
- Montants en euros, dates JJ/MM/AAAA.
- Mobile-first, utilisable à une main, réseau faible au gymnase.

## Stack (versions figées dans package.json)

- Astro 7.5 en **sortie statique** (pas d'adapter Netlify, pas de `@supabase/ssr`). Node >= 22.23.4.
- TypeScript **6.0.3** : ne pas passer en 7 tant que `@astrojs/check` ne le supporte pas.
- Tailwind 4 via `@tailwindcss/vite`. Composants maison déclarés avec `@utility` dans `src/styles/global.css`.
- `@supabase/supabase-js` côté navigateur avec la clé publishable. **Toute la sécurité est dans le RLS.**
- Vitest pour les fonctions pures (`tests/`).
- Netlify (offre gratuite) : 300 crédits/mois, 15 par déploiement prod, deploy previews gratuites. Regrouper les mises en prod.
- Supabase (offre gratuite), projet `crbc66-buvette` (ref `kmqqvncdfkelxtoykyyq`, région eu-west-3). Pause après ~1 semaine d'inactivité.

## Rôles

| Rôle | Accès |
| --- | --- |
| admin | tout : catalogue, prix, équipe, historique, suppression, exports |
| operateur | lit le catalogue, saisit des inventaires, voit seulement ses propres saisies |
| déclarant (besoin 3) | aucun compte ; uniquement les fonctions RPC `catalogue_dons()` et `declarer_don()` |

Comptes créés par l'admin dans le tableau de bord Supabase (pas d'inscription publique, pas d'email envoyé).
Le premier compte créé devient admin actif ; les suivants sont opérateurs inactifs, à activer dans `/admin/equipe/`.

## Organisation du code

- `supabase/migrations/` : migrations SQL versionnées (tables, fonctions, RLS). `supabase/seed.sql` : données de départ idempotentes.
- `supabase/tests/` : tests RLS (bloc DO qui se termine par une exception « BILAN RLS : X/X OK », rien n'est conservé).
- `src/lib/` : `supabase.ts` (client), `session.ts` (profil, garde de rôle, catalogue avec cache local),
  `file-attente.ts` (IndexedDB + renvoi), `dictee.ts` (analyse de texte dicté, pure, **non branchée** : dictée retirée de l'interface), `csv.ts`, `format.ts`, `ui.ts`.
- `src/pages/` : `connexion`, `inventaire`, `receptions` (entrées de marchandise, hors ligne), `admin/stock` (stock actuel), `admin/commande` (consommation + suggestion), `admin/calendrier`, `admin/inventaires` (historique + comparaison), `admin/produits` (produits + familles), `admin/equipe`.
- `src/lib/stock.ts` : calculs de stock purs (testés dans `tests/stock.test.ts`).
- `supabase/functions/lire-facture/` : Edge Function (Deno) qui lit une photo de facture avec l'API Claude et propose des lignes de réception. `supabase/functions/_shared/facture.ts` : fonctions pures partagées, testées dans `tests/facture.test.ts`. Exclu de `astro check` (imports `npm:` de Deno). Déployée via le MCP Supabase (fichiers `lire-facture/index.ts` + `_shared/facture.ts`, `verify_jwt` activé).
- `src/lib/facture.ts` : compression de la photo (JPEG, 1568 px max) et appel de la fonction.
- `src/lib/commande.ts` : consommation, stock actuel (dernier comptage + réceptions depuis), suggestion de commande. Fonctions pures testées dans `tests/commande.test.ts`.
- `.github/workflows/ping-supabase.yml` : appelle `public.ping()` lundi et jeudi pour éviter la pause Supabase. Sur un dépôt public, GitHub désactive les workflows planifiés après 60 jours sans activité du dépôt : relancer depuis l'onglet Actions si besoin.
- `public/sw.js` : service worker fait main (HTML réseau d'abord, `/_astro/` cache d'abord). Incrémenter `VERSION` si la liste des pages change.

## Principes techniques

- Les inventaires ne se modifient pas : correction = nouvel inventaire (l'admin peut supprimer l'ancien).
- Écriture via `enregistrer_inventaire()` et `enregistrer_reception()` (SECURITY INVOKER, atomiques, idempotentes grâce à `client_uuid`). La file hors ligne gère les deux types (`type` absent = inventaire).
- Aide à la commande : les matchs de la période sont pré-remplis depuis le calendrier (week-ends dont la date est entre les jours des deux inventaires) et restent modifiables, car un inventaire peut être fait avant ou après les matchs du jour.
- Hors ligne : chaque saisie est écrite en IndexedDB avant l'envoi, retirée après confirmation serveur. Relance au retour réseau, au retour sur l'app et toutes les 30 s. Pas de Background Sync (absent d'iOS).
- Dictée : **retirée de l'interface le 14/12/2026** à la demande de Sandro (reconnaissance jugée mauvaise : « coca » non reconnu, « coca zéro » confondu avec « coca »). `src/lib/dictee.ts` et ses tests sont conservés pour une reprise éventuelle ; `vocal.ts` (Web Speech) supprimé. Ne pas la réactiver sans accord.
- Lecture de facture (PR 6) : **payante** (API Anthropic, facturée à l'usage, hors abonnement Claude). Inactive tant que le secret `ANTHROPIC_API_KEY` n'est pas défini dans Supabase (Edge Functions > Secrets) : le bouton photo reste masqué. Modèle `claude-opus-5-5` (effort `low`, sortie structurée, repli automatique en cas de refus), changeable par le secret `MODELE_FACTURE`. Limites : 20 lectures/personne/24 h, 300/mois pour le club (`reserver_lecture_facture()`), prix d'achat TTC lu par unité (l'admin peut le reporter au catalogue), journal des tokens dans `lectures_facture` (lecture admin). La photo n'est pas stockée ; rien n'entre en stock sans validation à l'écran. Prévoir aussi une limite de dépense sur la console Anthropic.
- `role_courant()` est SECURITY DEFINER exécutable par `authenticated` : voulu (elle ne renvoie que le rôle de l'appelant). L'avertissement du linter Supabase est accepté, de même pour `reserver_lecture_facture()` et `terminer_lecture_facture()` (elles ne touchent que les lectures de l'appelant).

## Commandes

```bash
npm install
cp .env.example .env
npm run dev      # http://localhost:4321
npm test         # tests Vitest
npm run build    # astro check + build statique dans dist/
```

## Feuille de route

1. Besoin 1 (MVP) : inventaire, hors ligne, historique, comparaison, export CSV. ← fait (dictée retirée)
2. Besoin 2 : réceptions, calendrier des matchs, consommation par période, suggestion de commande (règle simple, calcul affiché). ← fait
3. Besoin 3 : déclarants + PIN 6 chiffres haché, page `/don` via QR, RPC `declarer_don()` avec limite de débit, tableau de bord des dons.

Questions encore ouvertes : caisse/TPE importable (besoin 2-3), composition des formules repas (hypothèse : simple ligne valorisée).
