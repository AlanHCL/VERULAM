// Service worker: keeps a copy of the whole game, so it opens and plays without a connection.
// vite.config.ts fills in the two constants at build time.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `verulam-${VERSION}`;

self.addEventListener('install', (e) => {
  // `reload` goes past the browser's own cache, so old and new files are never mixed.
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('verulam-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** The page itself comes from the network when there is one, so updates arrive straight away. */
async function page(request) {
  const saved = () => caches.match('./', { cacheName: CACHE });
  try {
    const late = new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000));
    const res = await Promise.race([fetch(request), late]);
    return res.ok ? res : ((await saved()) ?? res);
  } catch {
    return (await saved()) ?? Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.mode === 'navigate') e.respondWith(page(request));
  else e.respondWith(caches.match(request, { cacheName: CACHE, ignoreSearch: true }).then((hit) => hit ?? fetch(request)));
});
