const CACHE_NAME = 'lucof-pwa-v20261217';
const STATIC_EXT = /\.(?:css|js|png|jpg|jpeg|webp|svg|woff2?)$/i;

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll([
      '/manifest.webmanifest',
      '/assets/icon-192.png',
      '/assets/lucof-logo-anexo.png',
    ]).catch(() => {}))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never serve stale API responses, catalog prices, or HTML pages
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('.json')) return;
  if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req).catch(() => caches.match(req).then(cached => cached || new Response(
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lucof — Sem conexão</title><body style="font-family:system-ui,sans-serif;text-align:center;padding:60px 20px;background:#faf4ea;color:#211b14"><h1>Você está sem internet</h1><p>Verifique sua conexão e toque abaixo para tentar novamente.</p><button onclick="location.reload()" style="padding:12px 22px;border:0;border-radius:10px;background:#ee9200;font-weight:800;font-size:15px">Recarregar</button></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      )))
    );
    return;
  }
  if (STATIC_EXT.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => {
        const network = fetch(req).then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
