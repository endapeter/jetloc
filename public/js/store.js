// Flights live in IndexedDB on this device and nowhere else.
let db;
const open = () => db ??= new Promise((ok, no) => { const r = indexedDB.open('jetloc', 1); r.onupgradeneeded = () => { r.result.createObjectStore('flights', { keyPath: 'id' }); r.result.createObjectStore('kv'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (s, mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(s, mode), r = fn(t.objectStore(s)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const flights = { all: () => tx('flights', 'readonly', s => s.getAll()), put: f => tx('flights', 'readwrite', s => s.put(f)), del: id => tx('flights', 'readwrite', s => s.delete(id)) };
export const kv = { get: k => tx('kv', 'readonly', s => s.get(k)), set: (k, v) => tx('kv', 'readwrite', s => s.put(v, k)), del: k => tx('kv', 'readwrite', s => s.delete(k)) };
