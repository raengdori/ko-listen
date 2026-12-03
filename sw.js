const CACHE = 'ko-listen-v6';
const SHELL = ['./', './index.html', './core.js', './request.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => /^ko-listen-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// 앱 화면만 캐시. Gemini API 호출은 건드리지 않음.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok && SHELL.some(path => new URL(path, self.registration.scope).pathname === url.pathname)) {
          const key = url.pathname.endsWith('/') ? './' : e.request;
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}));
        }
        return res;
      })
      .catch(() => caches.match(url.pathname.endsWith('/') ? './' : e.request))
  );
});
