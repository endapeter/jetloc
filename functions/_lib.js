export const UA = 'JetLoc/1.0 (offline flight companion PWA)';

export const json = (data, { status = 200, maxAge = 0 } = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
});
export const fail = (status, code, message) => json({ error: code, message }, { status });

export async function get(url, { headers = {}, timeout = 9000 } = {}) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json', ...headers }, signal: AbortSignal.timeout(timeout) });
  return r;
}
export async function getJSON(url, opts) {
  const r = await get(url, opts);
  if (r.status === 204) return null;
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
  const t = await r.text();
  return t.trim() ? JSON.parse(t) : null;
}

/** Serve from Cloudflare's edge cache when possible. Only successful answers are stored. */
export async function cached(ctx, key, ttl, make) {
  const cache = globalThis.caches?.default;
  const req = new Request(`https://jetloc.cache/${key}`);
  const hit = await cache?.match(req);
  if (hit) return new Response(hit.body, hit);
  const res = await make();
  if (cache && res.status === 200) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set('cache-control', `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(req, copy));
  }
  return res;
}

export const icaoList = s => [...new Set((s ?? '').toUpperCase().split(',').filter(x => /^[A-Z][A-Z0-9]{3}$/.test(x)))].slice(0, 6);
