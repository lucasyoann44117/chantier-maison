// Garde l'application disponible hors connexion. Réseau d'abord, pour voir
// tout de suite les nouvelles versions ; le cache sert seulement en secours.
// Les données Supabase ne passent pas par ce cache.
const CACHE = 'chantier-v190';
const FICHIERS = [
  './', 'index.html', 'styles.css', 'app.js', 'db.js', 'config.js', 'maquette.html', 'vue3d.js', 'gant.js',
  'suite.js', 'suite.css', 'mode-pro.css', 'version.js',
  'manifest.webmanifest', 'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/icone-masquable-512.png',
  'icones/filigrane-clair.svg', 'icones/filigrane-sombre.svg',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    // 12/12/2026 : seulement les anciens caches du Chantier. Les autres applis de lucasyoann44117.github.io
    // (YSO, Véhicules…) partagent les mêmes caches : ne jamais y toucher.
    .then(cles => Promise.all(cles.filter(c => c.startsWith('chantier-') && c !== CACHE).map(c => caches.delete(c))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    // no-cache : le navigateur revalide auprès du serveur, une nouvelle version
    // s'affiche donc dès la publication.
    fetch(e.request, { cache: 'no-cache' })
      .then(rep => {
        const copie = rep.clone();
        caches.open(CACHE).then(c => c.put(e.request, copie));
        return rep;
      })
      .catch(() => caches.match(e.request)),
  );
});
