import { createClient } from '@supabase/supabase-js';

// URL et clé publishable : publiques par conception (toute la sécurité est dans le RLS).
// Valeurs par défaut écrites ici pour que le build ne dépende pas des variables Netlify ;
// les variables PUBLIC_SUPABASE_* restent prioritaires si elles sont définies.
const URL_PAR_DEFAUT = 'https://kmqqvncdfkelxtoykyyq.supabase.co';
const CLE_PAR_DEFAUT = 'sb_publishable_1g-WUu-0vJXW-_yjI8R6-g_0YLxw9EH';

const url = import.meta.env.PUBLIC_SUPABASE_URL || URL_PAR_DEFAUT;
const cle = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || CLE_PAR_DEFAUT;

// Client unique côté navigateur
export const supabase = createClient(url, cle, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

/** Vrai si l'erreur ressemble à une coupure réseau (à réessayer plus tard) */
export function estErreurReseau(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = String((err as { message?: string })?.message ?? err ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('fetch')
  );
}
