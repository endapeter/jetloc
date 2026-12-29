// Writes the file list and a content hash into sw.js, so each deploy updates installed copies.
// Airport layouts are left out: each phone fetches only the ones it needs.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (p !== path.join('public', 'data', 'layouts')) walk(p); } else if (!/^(sw\.js|_headers|404\.html)$/.test(e.name)) files.push('/' + path.relative('public', p).replaceAll('\\', '/')); } })('public');
files.sort(); const h = createHash('sha256'); for (const f of files) h.update(f).update(fs.readFileSync('public' + f));
// Scripts and styles get their own hash, so that a phone never mixes two versions. Line endings do not count.
const own = Object.fromEntries(files.filter(f => /\.(js|css)$/.test(f)).map(f => [f, createHash('sha256').update(fs.readFileSync('public' + f, 'utf8').replaceAll('\r', '')).digest('hex').slice(0, 12)]));
const src = fs.readFileSync('public/sw.js', 'utf8'), v = h.digest('hex').slice(0, 10);
fs.writeFileSync('public/sw.js', src.replace(/^const VERSION = .*$/m, `const VERSION = '${v}';`).replace(/^const FILES = .*$/m, `const FILES = ${JSON.stringify(files.map(f => f === '/index.html' ? '/' : f))};`).replace(/^const HASHES = .*$/m, `const HASHES = ${JSON.stringify(own)};`));
console.log('service worker', v, files.length, 'files');
