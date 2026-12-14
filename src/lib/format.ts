// Formatage français : euros, dates JJ/MM/AAAA

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export const formatEuros = (v: number): string => euros.format(v);
export const formatNombre = (v: number): string => nombre.format(v);

export function formatDateHeure(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `${date} ${heure}`;
}

/** Échappe le HTML pour l'insertion de texte utilisateur dans innerHTML */
export function echapper(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
