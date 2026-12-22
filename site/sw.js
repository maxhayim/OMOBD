// The Bluetooth app used to live at this address and kept an offline copy of
// itself. It has moved to app/. This replaces its old service worker: it clears
// that copy, removes itself and reloads the page, so visitors see the website.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const root = new URL('./', self.location).href;
    for (const name of (await caches.keys()).filter(n => n.startsWith('preobd-'))) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (request.url.startsWith(root) && !request.url.startsWith(root + 'app/')) await cache.delete(request);
      }
    }
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) {
      if (!client.url.startsWith(root + 'app/')) client.navigate(client.url);
    }
  })());
});
