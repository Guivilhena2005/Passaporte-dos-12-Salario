const CACHE = 'passaporte-static-network-v13-expense-layout-pots';
const STATIC = /^\/(css|js|assets)\//;
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('passaporte-static-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Never cache HTML, authentication, financial data or API responses.
  if (request.mode === 'navigate' || url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }
  if (!STATIC.test(url.pathname) || url.pathname === '/assets/sw.js') return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok && response.type === 'basic' && !response.redirected) {
        try { await (await caches.open(CACHE)).put(request, response.clone()); } catch {}
      }
      return response;
    } catch {
      return (await (await caches.open(CACHE)).match(request)) || Response.error();
    }
  })());
});
