# Buvette CRBC66

Application mobile (PWA) de gestion de la buvette du CRBC66 : inventaires, aide à la commande, suivi des gratuités.

## Démarrer en local

```bash
npm install
cp .env.example .env
npm run dev
```

## Mise en service (une seule fois)

1. **Supabase** (projet `crbc66-buvette`) : Authentication › Sign In / Providers › désactiver « Allow new users to sign up ».
2. Créer ton compte : Authentication › Users › Add user › email + mot de passe, cocher « Auto Confirm User ».
   Le premier compte devient automatiquement admin.
3. **Netlify** : Add new project › Import from GitHub › `crbc66-buvette`. Les réglages de build sont lus dans `netlify.toml`.
   Aucune variable obligatoire : l'URL et la clé publishable Supabase ont une valeur par défaut dans `src/lib/supabase.ts`.
4. Supabase › Authentication › URL Configuration : mettre l'URL Netlify dans « Site URL ».

## Base de données

- Migrations : `supabase/migrations/` (à appliquer dans l'ordre).
- Données de départ : `supabase/seed.sql`.
- Tests de sécurité : coller `supabase/tests/rls_besoin1.sql` dans l'éditeur SQL. Résultat attendu : `BILAN RLS : 17/17 OK`.

## Installer l'app sur un téléphone

- iPhone (Safari) : Partager › Sur l'écran d'accueil.
- Android (Chrome) : menu ⋮ › Installer l'application.
