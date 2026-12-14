// Export CSV compatible Google Sheets et tableurs français (séparateur ;)

function cellule(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Nombre au format français (virgule décimale) pour l'import tableur */
export const nombreCsv = (n: number): string => String(n).replace('.', ',');

export function versCsv(entetes: string[], lignes: unknown[][]): string {
  return [entetes, ...lignes].map((l) => l.map(cellule).join(';')).join('\r\n');
}

export function telechargerCsv(nomFichier: string, contenu: string): void {
  // BOM UTF-8 pour que les accents s'affichent correctement à l'ouverture
  const blob = new Blob(['﻿' + contenu], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomFichier;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
