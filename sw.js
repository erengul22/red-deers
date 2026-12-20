// Red Deers service worker: uygulamanın hızlı/çevrimdışı açılmasını ve bildirim göstermesini sağlar.
const CACHE = 'reddeers-v10';
const FILES = ['./', './index.html', './app.js', './firebase-config.js', './vendor/firebase.js', './manifest.json',
  './icons/logo.png', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Kendi dosyalarımız: önce internetten en yenisini al, internet yoksa hafızadakini ver.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch (_) {
      return (await c.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  }));
});

// Sunucudan (Firebase Cloud Messaging) gelen bildirim.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Red Deers', body: e.data ? e.data.text() : '' }; }
  const m = d.data || d.notification || d;
  e.waitUntil(self.registration.showNotification(m.title || 'Red Deers', {
    body: m.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    if (list.length) return list[0].focus();
    return self.clients.openWindow('./');
  }));
});
