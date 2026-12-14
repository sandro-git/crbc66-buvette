// Petits utilitaires d'interface

let minuteur: ReturnType<typeof setTimeout> | undefined;

/** Message bref en bas d'écran */
export function toast(message: string, duree = 3500): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(minuteur);
  minuteur = setTimeout(() => (el.hidden = true), duree);
}

export function messageErreur(err: unknown): string {
  return String((err as { message?: string })?.message ?? err ?? 'Erreur inconnue');
}
