// Newest version when online, saved copy when offline.
const CACHE = 'kidcal';
const FILES = ['./', 'style.css', 'app.js', 'planner.js', 'spelling.js', 'words.js', 'themes.js', 'symbols.js', 'fredoka.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-512.png', 'success-warm-chime.wav', 'notification-gentle-bell.wav', 'whoosh-short.wav', 'pop-bubble.wav'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(e.request, { cache: 'no-cache' }); // always ask for updates
      if (fresh.status === 200) await cache.put(e.request, fresh.clone());
      return fresh;
    } catch { return (await cache.match(e.request, { ignoreSearch: true })) ?? Response.error(); }
  })());
});
addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(([tab]) => tab ? tab.focus() : clients.openWindow('./')));
});
