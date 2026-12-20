// Garde le jeu en cache pour qu'il fonctionne sans connexion.
// À chaque mise à jour du site, incrémenter VERSION ici, APP_VERSION dans js/app.js et version.json.
const VERSION = 'lettres-v3';
const FILES = [
  './', './index.html', './css/style.css', './manifest.webmanifest',
  './js/app.js', './js/dawg.js', './js/rules.js', './js/game.js', './js/ai.js', './js/ai-worker.js', './js/net.js',
  './js/vendor-peerjs.min.js', './data/ods8.dawg',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

// Installation : télécharge chaque fichier depuis le serveur, sans passer par le cache HTTP du navigateur.
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION)
      .then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Page, code et styles : réseau d'abord (toujours la dernière version en ligne), cache si hors ligne.
function networkFirst(req) {
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000));
  return Promise.race([fetch(req.url, { cache: 'no-store' }), timeout])
    .then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    })
    .catch(() => caches.match(req, { ignoreSearch: true })
      .then(hit => hit || caches.match('./index.html')));
}

// Dictionnaire, PeerJS et icônes : cache d'abord, ils changent rarement (un changement passe par VERSION).
function cacheFirst(req) {
  return caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.json')) return; // toujours le réseau : sert à détecter les mises à jour
  const stable = /\/(data\/|icons\/|js\/vendor-)/.test(url.pathname);
  e.respondWith(stable ? cacheFirst(req) : networkFirst(req));
});
