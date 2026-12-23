/* La Nuova Eneide: service worker, strategia cache-first.
   IMPORTANTE: a ogni modifica del gioco cambia il numero di versione
   (enea-v1 -> enea-v2 -> ...), altrimenti i tablet già installati
   continuano a usare la copia salvata. */
const CACHE = 'enea-v1';

/* File indispensabili: se uno manca, l'installazione fallisce e viene ritentata. */
const CORE = ['./index.html', './manifest.json', './icon.svg'];

/* Caratteri di scrittura: deve essere lo stesso indirizzo usato in index.html. */
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Andika:wght@400;700&family=Lilita+One&display=swap';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

const INDEX = new URL('./index.html', self.location).href;
const ROOT = new URL('./', self.location).pathname;
const MATCH = { ignoreVary: true };

async function saveCore(cache) {
  await Promise.all(CORE.map(async path => {
    const res = await fetch(path, { cache: 'reload' });
    if (!res.ok) throw new Error(path + ': ' + res.status);
    /* Una risposta con redirect non può aprire una pagina: ne salviamo una copia pulita. */
    const clean = res.redirected
      ? new Response(await res.blob(), { status: 200, headers: { 'Content-Type': res.headers.get('Content-Type') || 'text/html' } })
      : res;
    await cache.put(path, clean);
  }));
}

/* I caratteri sono un extra: se non arrivano, il gioco funziona lo stesso. */
async function saveFonts(cache) {
  try {
    const res = await fetch(FONT_CSS, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) return;
    const css = await res.clone().text();
    await cache.put(FONT_CSS, res);
    const files = [...new Set([...css.matchAll(/url\(["']?(https:[^"')]+)["']?\)/g)].map(m => m[1]))];
    await Promise.allSettled(files.map(url => cache.add(new Request(url, { mode: 'cors', credentials: 'omit' }))));
  } catch (err) { /* si riprova alla prossima apertura con internet */ }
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
    await Promise.all(names.filter(n => n.startsWith('enea-') && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function cacheFirst(key, request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key, MATCH);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok && !res.redirected) await cache.put(key, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* Apertura del gioco, con o senza "index.html" nell'indirizzo. */
  if (req.mode === 'navigate') {
    if (url.origin === self.location.origin && (url.pathname === ROOT || url.pathname === ROOT + 'index.html')) {
      event.respondWith(cacheFirst(INDEX, req));
    }
    return;
  }

  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(
      cacheFirst(req.url, new Request(req.url, { mode: 'cors', credentials: 'omit' })).catch(() => Response.error())
    );
    return;
  }

  if (url.origin === self.location.origin && CORE.some(p => new URL(p, self.location).pathname === url.pathname)) {
    event.respondWith(cacheFirst(url.origin + url.pathname, req));
  }
});
