// Service worker de la buvette : permet d'ouvrir l'app sans réseau.
// - Pages HTML : réseau d'abord, repli sur le cache.
// - Fichiers /_astro/ (noms hachés, immuables) : cache d'abord.
// - Requêtes Supabase (autre domaine) : jamais interceptées.
// Incrémenter VERSION force le renouvellement du cache.

const VERSION = 'v6';
const CACHE = `buvette-${VERSION}`;
const PAGES = [
  '/',
  '/connexion/',
  '/inventaire/',
  '/admin/stock/',
  '/receptions/',
  '/admin/commande/',
  '/admin/calendrier/',
  '/admin/inventaires/',
  '/admin/produits/',
  '/admin/equipe/',
  '/manifest.webmanifest',
  '/icons/icone.svg',
  '/icons/icone-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const assets = new Set();
      for (const url of PAGES) {
        try {
          const rep = await fetch(url, { cache: 'no-cache' });
          if (!rep.ok) continue;
          if ((rep.headers.get('content-type') || '').includes('text/html')) {
            // Repère les scripts et styles référencés par la page pour les mettre en cache aussi
            const html = await rep.clone().text();
            for (const m of html.matchAll(/["'](\/_astro\/[^"']+)["']/g)) assets.add(m[1]);
          }
          await cache.put(url, rep);
        } catch {
          // Page indisponible pendant l'installation : elle sera mise en cache à la première visite
        }
      }
      await Promise.all([...assets].map((a) => cache.add(a).catch(() => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const cle of await caches.keys()) {
        if (cle !== CACHE) await caches.delete(cle);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_astro/')) {
    event.respondWith(
      caches.match(req).then(
        (cache) =>
          cache ||
          fetch(req).then((rep) => {
            const copie = rep.clone();
            if (rep.ok) caches.open(CACHE).then((c) => c.put(req, copie));
            return rep;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((rep) => {
        if (rep.ok) {
          const copie = rep.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname, copie));
        }
        return rep;
      })
      .catch(async () => (await caches.match(url.pathname)) || (await caches.match('/')) || Response.error()),
  );
});
