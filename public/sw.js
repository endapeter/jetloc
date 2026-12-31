// VERSION, FILES and HASHES are written by scripts/stamp-sw.mjs. Run "npm run build" after any change.
const VERSION = '4637ee799b';
const FILES = ["/data/LICENSE-maps.txt","/data/airports.json","/data/land.json","/data/layouts.json","/data/names-zh.json","/data/sights.json","/fonts/LICENSES.txt","/fonts/alegreya-latin-wght-normal.woff2","/fonts/courier-prime-latin-400-normal.woff2","/fonts/courier-prime-latin-700-normal.woff2","/fonts/im-fell-english-latin-400-italic.woff2","/fonts/im-fell-english-latin-400-normal.woff2","/fonts/kalam-latin-300-normal.woff2","/fonts/kalam-latin-400-normal.woff2","/fonts/lxgw-wenkai-subset.woff2","/icons/apple-touch-icon.png","/icons/box-night.svg","/icons/box.svg","/icons/icon-192.png","/icons/icon-512.png","/icons/icon.svg","/icons/maskable-512.png","/","/js/app.js","/js/boot.js","/js/connect.js","/js/flight.js","/js/flighty.js","/js/geo.js","/js/i18n.js","/js/notam.js","/js/sketch.js","/js/store.js","/js/taxi.js","/js/track.js","/js/window.js","/js/wx.js","/js/zh.js","/manifest.webmanifest","/style.css"];
const SHELL = `jetloc-${VERSION}`, PHOTOS = 'jetloc-photos';

const HASHES = {"/js/app.js":"3b2bb323a3df","/js/boot.js":"0d62d87dd18d","/js/connect.js":"89d88832df19","/js/flight.js":"854d4d9a0f2c","/js/flighty.js":"207557c477f9","/js/geo.js":"e6b5de8edba8","/js/i18n.js":"408618dd1eae","/js/notam.js":"0811c6abb199","/js/sketch.js":"0e138b9c7d54","/js/store.js":"47ff52df9682","/js/taxi.js":"c6f111e048f8","/js/track.js":"55938347ad82","/js/window.js":"2e060be9fb80","/js/wx.js":"2ccc9f48119d","/js/zh.js":"0411f4dcde10","/style.css":"178c38ea2315"};
const code = f => /\.(js|css)$/.test(f), html = r => (r.headers.get('content-type') ?? '').includes('text/html');

/** During a deploy the server can still answer with the last release. A file that is not the one this version was built with fails the install, and the phone tries again later with the old copy still working. */
async function fetchSound(f) {
  const r = await fetch(new Request(f, { cache: 'reload' })); if (!r.ok || f !== '/' && html(r)) throw new Error(`${f} is not ready`);
  if (HASHES[f]) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode((await r.clone().text()).replaceAll('\r', ''))), h = [...new Uint8Array(d)].slice(0, 6).map(x => x.toString(16).padStart(2, '0')).join(''); if (h !== HASHES[f]) throw new Error(`${f} is from another version`); }
  return r;
}
/** True when an installed copy holds a web page where a script should be, so it cannot start. */
async function stuck() {
  for (const k of await caches.keys()) if (k.startsWith('jetloc-') && k !== SHELL && k !== PHOTOS) { const c = await caches.open(k); for (const q of await c.keys()) if (code(new URL(q.url).pathname) && html(await c.match(q))) return true; }
  return false;
}
let mend = false;
self.addEventListener('install', e => e.waitUntil((async () => {
  const got = await Promise.all(FILES.map(async f => [f, await fetchSound(f)])), c = await caches.open(SHELL); await Promise.all(got.map(([f, r]) => c.put(f, r)));
  // A copy that cannot start cannot show the Reload button either, so it is replaced at once.
  if (await stuck()) { mend = true; await self.skipWaiting(); }
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('jetloc-') && k !== SHELL && k !== PHOTOS) await caches.delete(k); await self.clients.claim();
  if (mend) for (const w of await self.clients.matchAll({ type: 'window' })) w.navigate(w.url).catch(() => {});
})()));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (/(^|\.)airport-data\.com$/.test(u.hostname)) return e.respondWith((async () => { const c = await caches.open(PHOTOS), hit = await c.match(e.request.url); if (hit) return hit; const r = await fetch(e.request); await c.put(e.request.url, r.clone()); const k = await c.keys(); if (k.length > 40) await c.delete(k[0]); return r; })());
  // API answers are saved with each flight by the app itself, so they are never cached here.
  if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith((async () => { const c = await caches.open(SHELL); return await c.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreSearch: true }) ?? fetch(e.request); })());
});
