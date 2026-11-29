// Zag Science used to be installable from this website. The app is now iPhone-only, so this
// replacement removes the old offline copy from any browser that still has it, then steps aside.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));
    await self.registration.unregister();
    const windows = await self.clients.matchAll({ type: 'window' });
    windows.forEach(w => w.navigate(w.url).catch(() => {}));
  })());
});
