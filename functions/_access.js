// Who may open JetLoc. ACCESS_CODES holds one code per person: "Lydia: long-code, Sam: another-code".
// A correct code is swapped for a signed cookie. Removing or changing a code signs that person out everywhere.

export const MIN_CODE = 12;
const YEAR = 365 * 24 * 3600, enc = new TextEncoder();

/** Entries without a name, or with a code short enough to guess, are ignored. */
export function people(list) {
  return (list ?? '').split(/[\n,]/).map(s => { const i = s.indexOf(':'); return i < 1 ? null : { name: s.slice(0, i).trim(), code: s.slice(i + 1).trim() }; })
    .filter(p => p?.name && p.code.length >= MIN_CODE);
}

const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
/** Compares digests, so timing says nothing about the secret. */
async function same(a, b) { const [x, y] = await Promise.all([sha(a), sha(b)]); let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return d === 0; }

async function token({ name, code }) {
  const key = await crypto.subtle.importKey('raw', enc.encode(code), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`jetloc-access-1:${name}`)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function find(list, test) { let hit = null; for (const p of list) if (await test(p)) hit ??= p; return hit; }

const cookieName = url => url.protocol === 'https:' ? '__Host-jetloc' : 'jetloc';
export const byCode = (list, code) => find(list, p => same(p.code, String(code ?? '').trim()));
export async function byCookie(list, request) {
  const name = cookieName(new URL(request.url));
  const got = (request.headers.get('cookie') ?? '').split(';').map(s => s.trim()).find(s => s.startsWith(`${name}=`))?.slice(name.length + 1);
  return got ? find(list, async p => same(await token(p), got)) : null;
}
export async function cookieFor(person, url) {
  return `${cookieName(url)}=${await token(person)}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
}

export function lockPage({ wrong = false, unset = false } = {}) {
  const body = unset
    ? '<p>No access codes have been set up yet, so this JetLoc is closed to everyone. Its owner can add them in Cloudflare.</p>'
    : `<p>This one is for its owner and their friends. If you were given a code, enter it here.</p>
<form method="post" action="/unlock"><label for="code">Your code</label>
<input id="code" name="code" type="password" required autocomplete="current-password" autocapitalize="none" spellcheck="false"${wrong ? ' aria-invalid="true" aria-describedby="err"' : ''}>
${wrong ? '<p class="err" id="err" role="alert">That code is not on the list. Check it and try again.</p>' : ''}
<button>Open JetLoc</button></form>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>JetLoc</title><meta name="robots" content="noindex">
<meta name="theme-color" content="#efe7d5" media="(prefers-color-scheme:light)"><meta name="theme-color" content="#171d38" media="(prefers-color-scheme:dark)">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="JetLoc">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icons/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<style>
@font-face{font-family:Fell;src:url(/fonts/im-fell-english-latin-400-normal.woff2) format("woff2");font-display:swap}
@font-face{font-family:Text;font-weight:400 900;src:url(/fonts/alegreya-latin-wght-normal.woff2) format("woff2");font-display:swap}
:root{--paper:#efe7d5;--ink:#1d2742;--red:#a93626;--blue:#23648c;--box:url(/icons/box.svg);color-scheme:light}
@media(prefers-color-scheme:dark){:root{--paper:#171d38;--ink:#ece4cf;--red:#f0907c;--blue:#8cc3e2;--box:url(/icons/box-night.svg);color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:400 18px/1.45 Text,Georgia,serif}
main{max-width:480px;margin:0 auto;padding:max(18vh,env(safe-area-inset-top)) 20px 40px}
h1{font:400 clamp(34px,10.5vw,54px)/1.08 Fell,Georgia,serif;margin:0 0 12px;text-wrap:balance}p{margin:8px 0}
label{display:block;margin:28px 0 4px}input,button{font:inherit;color:inherit;min-height:48px;border:7px solid transparent;border-image:var(--box) 14/9px stretch}
input{width:100%;background:none;padding:4px 8px}button{margin-top:18px;padding:6px 18px;background:var(--ink) padding-box;color:var(--paper);cursor:pointer}
.err{color:var(--red)}:focus-visible{outline:2px solid var(--blue);outline-offset:3px;border-radius:2px}
</style></head><body><main><h1>This sketchbook is private</h1>${body}</main></body></html>`;
}
