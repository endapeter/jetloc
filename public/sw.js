// The two lines below are written by scripts/stamp-sw.mjs. Run "npm run build" after any change.
const VERSION = '3ebf1b517b';
const FILES = ["/data/LICENSE-maps.txt","/data/airports.json","/data/land.json","/data/layouts.json","/data/sights.json","/fonts/LICENSES.txt","/fonts/alegreya-latin-wght-normal.woff2","/fonts/courier-prime-latin-400-normal.woff2","/fonts/courier-prime-latin-700-normal.woff2","/fonts/im-fell-english-latin-400-italic.woff2","/fonts/im-fell-english-latin-400-normal.woff2","/fonts/kalam-latin-300-normal.woff2","/fonts/kalam-latin-400-normal.woff2","/icons/apple-touch-icon.png","/icons/box-night.svg","/icons/box.svg","/icons/icon-192.png","/icons/icon-512.png","/icons/icon.svg","/icons/maskable-512.png","/","/js/app.js","/js/connect.js","/js/flight.js","/js/flighty.js","/js/geo.js","/js/notam.js","/js/sketch.js","/js/store.js","/js/taxi.js","/js/track.js","/js/window.js","/js/wx.js","/manifest.webmanifest","/style.css"];
const SHELL = `jetloc-${VERSION}`, PHOTOS = 'jetloc-photos';

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('jetloc-') && k !== SHELL && k !== PHOTOS) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (/(^|\.)airport-data\.com$/.test(u.hostname)) return e.respondWith((async () => { const c = await caches.open(PHOTOS), hit = await c.match(e.request.url); if (hit) return hit; const r = await fetch(e.request); await c.put(e.request.url, r.clone()); const k = await c.keys(); if (k.length > 40) await c.delete(k[0]); return r; })());
  // API answers are saved with each flight by the app itself, so they are never cached here.
  if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith((async () => { const c = await caches.open(SHELL); return await c.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreSearch: true }) ?? fetch(e.request); })());
});
