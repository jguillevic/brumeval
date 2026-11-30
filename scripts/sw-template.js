// Service worker de la version web (GitHub Pages, sous-chemin /brumeval/ ou n'importe quel dossier) :
// généré par scripts/build-web.mjs, qui remplace VERSION et ASSETS. Tous les chemins sont relatifs à sa portée.
//  - fichiers à empreinte de Vite (assets/nom-<hash>.ext) : cache d'abord (leur contenu ne change jamais) ;
//  - la page (index.html) : réseau d'abord, avec repli sur la dernière version en cache (jeu solo hors ligne) ;
//  - polices Google : cache d'abord (les feuilles de style de Google : réseau d'abord) ;
//  - tout le reste (PeerJS et sa mise en relation, serveur WebSocket…) n'est pas touché.
// À l'installation : la page, le JS et le CSS seulement (ASSETS). Les textures et les sons sont mis en cache à la demande
// (cache d'abord) ; la page y ajoute les textures du démarrage par un message { precache: [urls] }. Le jeu solo reste
// donc jouable hors ligne pour tout ce qui a déjà été joué.
// Une nouvelle version n'écrase pas un onglet ouvert : elle ne bascule d'elle-même qu'à la toute première installation ;
// sinon elle attend la fermeture des onglets, ou le message 'skipWaiting' (bandeau « Nouvelle version disponible »).
// Les caches des versions précédentes ne sont effacés que si plus aucun onglet ne les utilise.
const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const PREFIX = 'brumeval-';
const CACHE = `${PREFIX}${VERSION}`;
const FONTS = `${PREFIX}polices`;
const scope = new URL(self.registration.scope);
const INDEX = new URL('index.html', scope).href;
const MARK = `name="brumeval-version" content="${VERSION}"`; // posée dans index.html par le build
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
    // Première installation (aucun service worker actif, donc aucun onglet à bousculer) : on bascule tout de suite.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Des onglets de l'ancienne version peuvent encore avoir besoin de leur cache : on ne l'efface que si personne ne l'utilise.
    const used = (await self.clients.matchAll({ type: 'window' })).length > 0;
    if (!used) for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE && k !== FONTS) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const d = event.data;
  if (d === 'skipWaiting') self.skipWaiting();
  else if (Array.isArray(d?.precache)) {
    // Textures du démarrage (déjà téléchargées par la page : le cache HTTP les resservira).
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      for (const u of d.precache) {
        const url = new URL(u, scope);
        if (url.origin !== scope.origin || !HASHED.test(url.pathname) || await cache.match(url.href)) continue;
        try { await cache.add(url.href); } catch { /* repris à la demande */ }
      }
    })());
  }
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  // Un onglet d'une ancienne version peut demander un fichier que seul son ancien cache a encore.
  const hit = await cache.match(request) ?? await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone()).catch(() => {});
  return res;
}

// `page` : la page du jeu. On la redemande toujours au serveur (no-cache : revalidation, pas le cache HTTP), et on ne la
// range dans le cache de cette version que si elle porte la marque de cette version.
async function networkFirst(request, cacheName, key, timeoutMs, page = false) {
  const cache = await caches.open(cacheName);
  const net = (page ? fetch(INDEX, { cache: 'no-cache' }) : fetch(request)).then(async (res) => {
    if (page) {
      if (res.ok && (await res.clone().text()).includes(MARK)) cache.put(key, res.clone()).catch(() => {});
    } else if (res.ok || res.type === 'opaque') cache.put(key, res.clone()).catch(() => {});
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
      event.respondWith(networkFirst(req, CACHE, INDEX, 4000, true));
      return;
    }
    if (HASHED.test(url.pathname)) event.respondWith(cacheFirst(req, CACHE));
    return;
  }
  if (url.hostname === 'fonts.gstatic.com') event.respondWith(cacheFirst(req, FONTS));
  else if (url.hostname === 'fonts.googleapis.com') event.respondWith(networkFirst(req, FONTS, req.url, 3000));
});
