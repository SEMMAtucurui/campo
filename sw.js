const CACHE_SHELL = 'semma-campo-shell-v1';
const CACHE_SHARED = 'semma-campo-shared-v1';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_SHELL).then(cache => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_SHELL && k !== CACHE_SHARED).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Intercepta fotos compartilhadas pelo Timestamp Camera / Galeria no Android
  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith((async () => {
      try {
        const formData = await event.request.formData();
        const files = formData.getAll('photos');
        const cache = await caches.open(CACHE_SHARED);
        // Limpa compartilhamento anterior
        const oldKeys = await cache.keys();
        await Promise.all(oldKeys.map(k => cache.delete(k)));

        const meta = [];
        let idx = 0;
        for (const file of files) {
          if (file && typeof file.arrayBuffer === 'function') {
            const key = './__shared_photo_' + idx;
            const buf = await file.arrayBuffer();
            await cache.put(key, new Response(buf, {
              headers: {
                'Content-Type': file.type || 'image/jpeg',
                'X-File-Name': encodeURIComponent(file.name || ('timestamp_' + (idx + 1) + '.jpg'))
              }
            }));
            meta.push({ key, name: file.name || ('timestamp_' + (idx + 1) + '.jpg'), type: file.type || 'image/jpeg' });
            idx++;
          }
        }
        await cache.put('./__shared_meta.json', new Response(JSON.stringify(meta), {
          headers: { 'Content-Type': 'application/json' }
        }));
      } catch (e) {}
      return Response.redirect('./index.html?shared=1', 303);
    })());
    return;
  }

  // Só faz cache-first para arquivos estáticos da própria origem
  if (event.request.method === 'GET' && url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then(cached => cached || fetch(event.request).then(resp => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_SHELL).then(c => c.put(event.request, clone));
        }
        return resp;
      }).catch(() => caches.match('./index.html')))
    );
  }
});
