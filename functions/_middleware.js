import { json, fail } from './_lib.js';
import { people, byCode, byCookie, cookieFor, lockPage } from './_access.js';

// Fetched by the phone without cookies, or needed to draw the lock page. Nothing private is in them.
const OPEN = /^\/(manifest\.webmanifest|(icons|fonts)\/[\w.-]+)$/;
const LOCAL = /^(localhost|127\.0\.0\.1)$/;

const page = (opts, status) => new Response(lockPage(opts), { status, headers: {
  'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
} });

/** Runs before every file and every API route, on production and on previews. */
export async function onRequest({ request, env, next }) {
  const url = new URL(request.url), path = url.pathname, list = people(env.ACCESS_CODES);
  if (!env.ACCESS_CODES?.trim() && LOCAL.test(url.hostname)) return next();
  if (OPEN.test(path)) return next();

  const wantsJSON = path.startsWith('/api/') || (request.headers.get('accept') ?? '').includes('application/json');
  // Forgotten or unusable codes close the site; they never open it.
  if (!list.length) return wantsJSON ? fail(503, 'no_codes', 'This JetLoc has no access codes set up yet.') : page({ unset: true }, 503);

  if (path === '/unlock') {
    if (request.method !== 'POST') return Response.redirect(new URL('/', url), 303);
    const form = await request.formData().catch(() => null), who = await byCode(list, form?.get('code'));
    if (!who) return wantsJSON ? fail(401, 'passcode', 'That code is not on the list. Check it and try again.') : page({ wrong: true }, 401);
    const cookie = await cookieFor(who, url);
    if (wantsJSON) { const ok = json({ ok: true }); ok.headers.set('set-cookie', cookie); return ok; }
    return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': cookie, 'cache-control': 'no-store' } });
  }

  // Copies installed before the lock existed send the passcode from their settings, and get their cookie this way.
  const header = request.headers.get('x-jetloc-passcode');
  const who = await byCookie(list, request) ?? (header ? await byCode(list, header) : null);
  if (!who) {
    if (wantsJSON) return fail(401, 'passcode', 'This JetLoc needs your access code. Add it under Passcode in the Logbook settings.');
    const html = request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html');
    return html ? page({}, 401) : new Response('Locked', { status: 401, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
  }

  const res = await next(), out = new Response(res.body, res);
  // Each visit renews the cookie, so regular users are not asked again.
  if (path === '/' || path.startsWith('/api/')) out.headers.append('set-cookie', await cookieFor(who, url));
  const cc = out.headers.get('cache-control'); if (cc?.includes('public')) out.headers.set('cache-control', cc.replace('public', 'private'));
  return out;
}
