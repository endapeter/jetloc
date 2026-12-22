import test from 'node:test'; import assert from 'node:assert/strict';
import { onRequest } from '../functions/_middleware.js';
import { people } from '../functions/_access.js';
const CODES = 'Lydia: correct-horse-battery, Sam: another-long-code';
const call = async (path, { codes = CODES, host = 'https://jetloc.test', ...init } = {}) => { let reached = false; const res = await onRequest({ request: new Request(host + path, init), env: { ACCESS_CODES: codes }, next: async () => { reached = true; return new Response('inside', { headers: { 'cache-control': 'public, max-age=60' } }); } }); return { res, reached }; };
const enter = (code, headers = {}, codes) => call('/unlock', { method: 'POST', body: new URLSearchParams({ code }), headers, codes });
const cookieOf = r => r.res.headers.get('set-cookie').split(';')[0];

test('strangers reach no page, file or API route', async () => {
  for (const p of ['/', '/index.html', '/sw.js', '/js/app.js', '/data/airports.json', '/api/wx?ids=EGLL', '/api/aircraft?reg=G-XWBA', '/icons/../js/app.js', '/icons/%2e%2e/api/wx', '/unlock/x']) { const r = await call(p); assert.equal(r.reached, false, p); assert.equal(r.res.status, 401, p); }
  for (const method of ['POST', 'HEAD', 'OPTIONS']) assert.equal((await call('/api/wx', { method })).reached, false);
  assert.match(await (await call('/', { headers: { accept: 'text/html' } })).res.text(), /private/); assert.equal((await (await call('/api/wx')).res.json()).error, 'passcode'); });
test('only the manifest, icons and fonts are open', async () => { for (const p of ['/manifest.webmanifest', '/icons/icon.svg', '/fonts/a.woff2']) assert.ok((await call(p)).reached, p); });
test('a code opens the site with a locked-down cookie', async () => {
  const r = await enter(' another-long-code '); assert.equal(r.res.status, 303); assert.match(r.res.headers.get('set-cookie'), /^__Host-jetloc=[0-9a-f]{64}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax; Secure$/);
  const cookie = cookieOf(r), api = await call('/api/wx', { headers: { cookie } }); assert.ok(api.reached); assert.equal(api.res.headers.get('cache-control'), 'private, max-age=60'); assert.ok(api.res.headers.get('set-cookie')); assert.ok((await call('/js/app.js', { headers: { cookie } })).reached); });
test('wrong codes and forged cookies fail', async () => {
  for (const c of ['', 'Sam', 'another-long-cod', 'another-long-code2']) { const r = await enter(c); assert.equal(r.res.status, 401); assert.equal(r.res.headers.get('set-cookie'), null); }
  assert.equal((await enter('nope', { accept: 'application/json' })).res.status, 401); assert.equal((await call('/', { headers: { cookie: `__Host-jetloc=${'0'.repeat(64)}` } })).reached, false); });
test('removing or changing one code signs out that person only', async () => {
  const sam = cookieOf(await enter('another-long-code')), lydia = cookieOf(await enter('correct-horse-battery'));
  for (const codes of ['Lydia: correct-horse-battery', 'Lydia: correct-horse-battery, Sam: a-new-longer-code']) { assert.equal((await call('/', { codes, headers: { cookie: sam } })).reached, false); assert.ok((await call('/', { codes, headers: { cookie: lydia } })).reached); } });
test('missing or unusable codes close a deployed site, and leave localhost open only when blank', async () => {
  for (const codes of ['', '  ', 'Sam: short', 'no-name-just-a-code']) { const r = await call('/', { codes }); assert.equal(r.reached, false); assert.equal(r.res.status, 503); }
  assert.ok((await call('/', { codes: '', host: 'http://localhost:8788' })).reached); assert.equal((await call('/', { host: 'http://localhost:8788' })).reached, false);
  assert.deepEqual(people('A: x:y-is-a-fine-code\nB: short').map(p => [p.name, p.code]), [['A', 'x:y-is-a-fine-code']]); });
test('installed copies from before the lock get a cookie from their passcode setting', async () => { const r = await call('/api/wx', { headers: { 'x-jetloc-passcode': 'correct-horse-battery' } }); assert.ok(r.reached); assert.ok(r.res.headers.get('set-cookie')); assert.equal((await call('/api/wx', { headers: { 'x-jetloc-passcode': 'x' } })).reached, false); });
