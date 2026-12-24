/* Tokyo Haritası service worker: the app works offline after the first visit.
   App shell: stale-while-revalidate (new versions arrive on the next launch). Map tiles + fonts: cache-first. */
const APP = 'tokyo-app-cdf7f00b64', TILES = 'tokyo-harita-1', ESKI = 'tokyo-tiles-v2';   // ESKI: önceki çizim; açık kalmış eski sürüm onu kullanır, yenisi inince uygulama siler
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith('tokyo-app-') && k !== APP) || (k.startsWith('tokyo-tiles-') && k !== ESKI) || (k.startsWith('tokyo-harita-') && k !== TILES)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url); if (u.origin !== location.origin) return;          // GitHub API, Google links etc. go straight to the network
  const scope = new URL(self.registration.scope).pathname;
  const path = u.pathname.startsWith(scope) ? u.pathname.slice(scope.length) : u.pathname;
  if (req.mode === 'navigate' || path === '' || path === 'index.html') {
    e.respondWith(caches.open(APP).then(async c => {
      const hit = await c.match('index.html');
      const net = fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })).then(r => { if (r.ok) c.put('index.html', r.clone()); return r; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('Çevrimdışı', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }));
    return;
  }
  const eski = /^(tiles|fonts)\//.test(path), data = eski || /^harita\//.test(path);
  e.respondWith(caches.open(eski ? ESKI : data ? TILES : APP).then(async c => {
    const hit = await c.match(path, { ignoreSearch: true }) || await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    // misses skip the browser's HTTP cache, so a chunk can never come from an older map version than its index
    const r = await fetch(data ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : req); if (r.ok && data) c.put(path, r.clone()).catch(() => { /* yer yok: harita yine çizilir */ }); return r;
  }));
});

/* Bildirim: not deposundaki iş akışı gönderir (bildirim.yml). Gelen her ileti hemen gösterilir: Safari görünmeyen iletiye izin vermez. */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { try { d = { body: e.data.text() }; } catch (y) { /* boş ileti */ } }
  e.waitUntil(self.registration.showNotification(d.title || 'Tokyo Haritası', { body: d.body || '', tag: d.tag || 'tokyo', renotify: true, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: d.url || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const u = new URL((e.notification.data && e.notification.data.url) || '', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ git: u }); return c.focus(); }
    return self.clients.openWindow(u);
  }));
});

