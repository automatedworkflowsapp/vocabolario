// Service worker: l'app si apre anche offline. I dati stanno nel telefono (localStorage),
// le chiamate allo script Google passano sempre dalla rete.
// Pagina dell'app: prima la rete (scavalcando la cache HTTP di GitHub, 10 minuti), la copia salvata solo se offline.
const VERSION = 'voc-v16';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png'];

self.addEventListener('install', e => {
  // cache: 'reload' = scarica davvero dal server, non dalla cache del browser
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;   // script Google: sempre rete
  const isPage = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  if (isPage) {
    // rete prima (max 4 s), poi copia salvata: così una nuova versione arriva alla prima apertura
    e.respondWith(caches.open(VERSION).then(async cache => {
      try {
        const r = await withTimeout(fetch(req, { cache: 'no-store' }), 4000);
        if (r.ok) cache.put('./index.html', r.clone());
        return r;
      } catch (_) {
        return (await cache.match('./index.html')) || (await cache.match(req, { ignoreSearch: true })) || Response.error();
      }
    }));
    return;
  }
  // icone e manifest: copia salvata subito, aggiornamento in background
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
