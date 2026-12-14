// Reconnaissance vocale du navigateur (Web Speech API), en bonus.
// Indisponible ou peu fiable sur certains téléphones : la voie principale reste
// le micro du clavier dans le champ texte.

interface ResultatReconnaissance {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface Reconnaissance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: ResultatReconnaissance) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type ConstructeurReconnaissance = new () => Reconnaissance;

function constructeur(): ConstructeurReconnaissance | null {
  const w = window as unknown as {
    SpeechRecognition?: ConstructeurReconnaissance;
    webkitSpeechRecognition?: ConstructeurReconnaissance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const vocalDisponible = (): boolean => constructeur() !== null;

/** Lance une écoute unique ; renvoie le texte reconnu (ou lève une erreur lisible) */
export function ecouter(): { promesse: Promise<string>; arreter: () => void } {
  const C = constructeur();
  if (!C) return { promesse: Promise.reject(new Error('Dictée non disponible sur ce navigateur')), arreter: () => {} };
  const rec = new C();
  rec.lang = 'fr-FR';
  rec.continuous = false;
  rec.interimResults = false;

  const promesse = new Promise<string>((resolve, reject) => {
    let texte = '';
    rec.onresult = (e) => {
      texte = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? '')
        .join(' ');
    };
    rec.onerror = (e) => {
      const messages: Record<string, string> = {
        'not-allowed': 'Micro refusé. Autorise le micro dans les réglages du navigateur.',
        network: 'La dictée du navigateur a besoin du réseau. Utilise le micro du clavier.',
        'no-speech': 'Rien entendu. Réessaie en parlant plus près.',
        'service-not-allowed': 'Dictée bloquée (Siri désactivé ?). Utilise le micro du clavier.',
      };
      reject(new Error(messages[e.error] ?? `Erreur de dictée : ${e.error}`));
    };
    rec.onend = () => resolve(texte.trim());
  });
  rec.start();
  return { promesse, arreter: () => rec.stop() };
}
