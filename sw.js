/* Branco Peres · Service Worker v10 — Chamados Críticos Flow v4.0 Premium BI + Favicon Branco Peres */
const CACHE = 'chamados-controle-v10-flow-bi-favicon';
const APP_SHELL = ['/', '/index.html'];

function isImageAsset(url) {
  return url.origin === self.location.origin && /\.(?:png|jpe?g|webp|svg|ico)$/i.test(url.pathname);
}

function isStaticAsset(url) {
  return url.origin === self.location.origin && (
    url.pathname.startsWith('/static/') ||
    /\.(?:woff2?)$/i.test(url.pathname)
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(APP_SHELL.map((path) => cache.add(path))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.host.includes('script.google.com') || url.host.includes('googleusercontent.com')) return;

  // Imagens (como /logo-branco-peres.png): valida Content-Type image/* antes de usar ou salvar em cache
  if (isImageAsset(url)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const ct = (response && response.headers && response.headers.get('content-type')) || '';
          if (response && response.ok && ct.startsWith('image/')) {
            const clone = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Bundles estáticos versionados
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response && response.ok && url.origin === self.location.origin) {
          const clone = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      }))
    );
    return;
  }

  // HTML e rotas de navegação: network-first com fallback apenas para documentos
  event.respondWith(
    fetch(request, { cache: 'no-store' })
      .then((response) => {
        if (response && response.ok && url.origin === self.location.origin) {
          const clone = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('/index.html')))
  );
});
