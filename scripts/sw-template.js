// Service worker de la version web (GitHub Pages, sous-chemin /brumeval/ ou n'importe quel dossier) :
// généré par scripts/build-web.mjs, qui remplace VERSION et ASSETS. Tous les chemins sont relatifs à sa portée.
//  - fichiers à empreinte de Vite (assets/nom-<hash>.ext) : cache d'abord (leur contenu ne change jamais) ;
//  - la page (index.html) : réseau d'abord, avec repli sur la dernière version en cache (jeu solo hors ligne) ;
//  - polices Google : cache d'abord (les feuilles de style de Google : réseau d'abord) ;
//  - tout le reste (PeerJS et sa mise en relation, serveur WebSocket…) n'est pas touché.
// À l'installation, tous les fichiers du jeu sont mis en cache, pour jouer seul sans réseau dès la visite suivante.
// Une nouvelle version attend que les onglets de l'ancienne soient fermés (sauf s'il n'y en a qu'un : on bascule),
// puis efface les caches des versions précédentes.
const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const PREFIX = 'brumeval-';
const CACHE = `${PREFIX}${VERSION}`;
const FONTS = `${PREFIX}polices`;
const scope = new URL(self.registration.scope);
const INDEX = new URL('index.html', scope).href;
const HASHED = /\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // La page d'abord (indispensable), puis le reste fichier par fichier : un échec isolé n'empêche pas l'installation.
    await cache.add(new Request(INDEX, { cache: 'reload' }));
    const urls = ASSETS.map((a) => new URL(a, scope).href);
    let i = 0;
    const worker = async () => {
      while (i < urls.length) {
        const url = urls[i++];
        if (await cache.match(url)) continue;
        try { await cache.add(url); } catch { /* repris à la demande */ }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    // Un seul onglet (celui qui vient de charger cette version) : inutile d'attendre.
    const clients = await self.clients.matchAll({ type: 'window' });
    if (clients.length <= 1) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE && k !== FONTS) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => { if (event.data === 'skipWaiting') self.skipWaiting(); });

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone()).catch(() => {});
  return res;
}

async function networkFirst(request, cacheName, key, timeoutMs) {
  const cache = await caches.open(cacheName);
  const net = fetch(request).then((res) => {
    if (res.ok || res.type === 'opaque') cache.put(key, res.clone()).catch(() => {});
    return res;
  });
  net.catch(() => {});
  // Réseau trop lent (connexion qui traîne) : la copie en cache sert au bout de timeoutMs, le réseau la rafraîchira.
  const slow = new Promise((resolve) => setTimeout(resolve, timeoutMs, null));
  try {
    const res = await Promise.race([net, slow]);
    if (res) return res;
    const hit = await cache.match(key, { ignoreSearch: true });
    return hit ?? await net;
  } catch {
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    throw new Error('hors ligne');
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === scope.origin) {
    if (!url.href.startsWith(scope.href)) return;
    if (req.mode === 'navigate' || url.href === INDEX || url.href === scope.href) {
      event.respondWith(networkFirst(req, CACHE, INDEX, 4000));
      return;
    }
    if (HASHED.test(url.pathname)) event.respondWith(cacheFirst(req, CACHE));
    return;
  }
  if (url.hostname === 'fonts.gstatic.com') event.respondWith(cacheFirst(req, FONTS));
  else if (url.hostname === 'fonts.googleapis.com') event.respondWith(networkFirst(req, FONTS, req.url, 3000));
});
