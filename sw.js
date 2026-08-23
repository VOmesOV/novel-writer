// sw.js — service worker: cache-first เพื่อใช้งานออฟไลน์
// อัปเดตแอปเมื่อไร ให้ bump เลขเวอร์ชันนี้เสมอ
const CACHE = 'webwriter-v4';

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/wordcount.js',
  './js/ordering.js',
  './js/ui/components.js',
  './js/ui/home.js',
  './js/ui/write.js',
  './js/ui/sheet.js',
  './js/ui/ideas.js',
  './js/ui/timeline.js',
  './js/ui/graph.js',
  './js/ui/eventmap.js',
  './js/ui/characters.js',
  './js/ui/arcs.js',
  './js/ui/worldnotes.js',
  './js/ui/stats.js',
  './js/ui/more.js',
  './js/ui/versions.js',
  './js/ui/backup.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => {
        // ออฟไลน์และไม่มีใน cache: ถ้าเป็นการเปิดหน้า ให้ส่ง index.html
        if (e.request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});
