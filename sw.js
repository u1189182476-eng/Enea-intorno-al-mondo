/* La Nuova Eneide: service worker per gioco offline PWA (versione enea-v2) */
const CACHE = 'enea-v2';

const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon.svg'
];

const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Andika:wght@400;700&family=Lilita+One&display=swap';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

const INDEX = new URL('./index.html', self.location).href;
const ROOT = new URL('./', self.location).pathname;
const MATCH_OPT = { ignoreVary: true };

async function saveCore(cache) {
  await Promise.all(CORE.map(async path => {
    try {
      const res = await fetch(path, { cache: 'reload' });
      if (!res.ok) {
        console.warn('Risorsa non disponibile per pre-cache:', path, res.status);
        return;
      }
      const clean = res.redirected
        ? new Response(await res.blob(), {
            status: 200,
            headers: { 'Content-Type': res.headers.get('Content-Type') || 'text/html' }
          })
        : res;
      await cache.put(path, clean);
    } catch (err) {
      console.warn('Errore pre-cache per', path, err);
    }
  }));
}

async function saveFonts(cache) {
  try {
    const res = await fetch(FONT_CSS, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) return;
    const css = await res.clone().text();
    await cache.put(FONT_CSS, res);
    const files = [...new Set([...css.matchAll(/url\(["']?(https:[^"')]+)["']?\)/g)].map(m => m[1]))];
    await Promise.allSettled(files.map(url => cache.add(new Request(url, { mode: 'cors', credentials: 'omit' }))));
  } catch (err) {
    // Si ritenterà al prossimo avvio online
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await saveCore(cache);
    await saveFonts(cache);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter(n => n.startsWith('enea-') && n !== CACHE)
        .map(n => caches.delete(n))
    );
    await self.clients.claim();
  })());
});

async function cacheFirst(key, request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key, MATCH_OPT);
  if (saved) return saved;

  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected) {
      await cache.put(key, res.clone());
    }
    return res;
  } catch (err) {
    // Se siamo offline e la richiesta è di navigazione, restituisci l'indice
    if (request.mode === 'navigate') {
      const fallback = await cache.match(INDEX, MATCH_OPT) || await cache.match(ROOT, MATCH_OPT);
      if (fallback) return fallback;
    }
    throw err;
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Navigazione principale (apertura del gioco)
  if (req.mode === 'navigate') {
    if (url.origin === self.location.origin && (url.pathname === ROOT || url.pathname === ROOT + 'index.html')) {
      event.respondWith(cacheFirst(INDEX, req));
    }
    return;
  }

  // Font Google (CSS e file .woff2)
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(
      cacheFirst(req.url, new Request(req.url, { mode: 'cors', credentials: 'omit' })).catch(() => Response.error())
    );
    return;
  }

  // Risorse del repository (HTML, icone PNG/SVG, manifest)
  if (url.origin === self.location.origin) {
    const isCore = CORE.some(p => new URL(p, self.location).pathname === url.pathname);
    if (isCore) {
      event.respondWith(cacheFirst(url.origin + url.pathname, req));
      return;
    }
  }

  // Fallback generico cache-first
  event.respondWith(cacheFirst(req.url, req).catch(() => fetch(req)));
});
