// Reads Natural Earth 1:10m files (public domain) and names what is in them. Used by build-sights.mjs and build-zh.mjs.
import fs from 'node:fs';
import zlib from 'node:zlib';
const BASE = 'https://naturalearth.s3.amazonaws.com/';

/** The files inside a zip, by extension. Natural Earth uses only stored and deflated entries. */
function unzip(b) {
  const out = {}; let end = b.length - 22; while (b.readUInt32LE(end) !== 0x06054b50) end--;
  for (let i = 0, p = b.readUInt32LE(end + 16); i < b.readUInt16LE(end + 10); i++) {
    const size = b.readUInt32LE(p + 20), n = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + n);
    const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(from, from + size);
    out[name.split('.').at(-1)] = b.readUInt16LE(p + 10) ? zlib.inflateRawSync(raw) : raw;
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}
function table(b) {
  const fields = []; for (let o = 32; b[o] !== 13; o += 32) fields.push([b.toString('latin1', o, o + 11).split('\0')[0].toLowerCase(), b[o + 16]]);
  const head = b.readUInt16LE(8), len = b.readUInt16LE(10);
  return Array.from({ length: b.readUInt32LE(4) }, (_, i) => { let p = head + i * len + 1; return Object.fromEntries(fields.map(([k, n]) => [k, b.toString('utf8', p, p += n).replace(/\0/g, '').trim()])); });
}
/** Points as [lat, lon]; polygons as a list of rings. */
function shapes(b) {
  const out = [];
  for (let p = 100; p < b.length;) {
    const len = b.readInt32BE(p + 4) * 2, q = p + 8, type = b.readInt32LE(q) % 10, xy = o => [b.readDoubleLE(o + 8), b.readDoubleLE(o)];
    if (type === 1) out.push(xy(q + 4)); else if (type === 5) {
      const parts = b.readInt32LE(q + 36), n = b.readInt32LE(q + 40), at = Array.from({ length: parts }, (_, i) => b.readInt32LE(q + 44 + 4 * i)).concat(n), o = q + 44 + 4 * parts;
      out.push(at.slice(0, -1).map((s, i) => Array.from({ length: at[i + 1] - s }, (_, j) => xy(o + 16 * (s + j)))));
    } else out.push(null);
    p = q + len;
  }
  return out;
}
export async function load(path) {
  fs.mkdirSync('.cache', { recursive: true }); const file = `.cache/${path.split('/')[1]}.zip`;
  if (!fs.existsSync(file)) { const r = await fetch(`${BASE}${path}.zip`); if (!r.ok) throw new Error(`${path}: ${r.status}`); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); }
  const z = unzip(fs.readFileSync(file)), s = shapes(z.shp); return table(z.dbf).map((x, i) => ({ ...x, shape: s[i] })).filter(x => x.shape);
}

export const tidy = s => s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()).replace(/\b(Of|The|De|Al)\b/g, (c, _, i) => i ? c.toLowerCase() : c) : s;
// Two names are wrong or cut short in the source.
const FIX = { 'Enugu Nigeria': 'Niger Delta', Ahag: 'Ahaggar Mountains' };
export const named = x => { const n = FIX[x.name_en] ?? tidy(x.name_en || x.name || '').replace(/\s*\(.*\)$/, ''); return n && n[0].toUpperCase() + n.slice(1); };
/** The source's English lake names are bare ("Erie"), so its usual names are used where they are English already. */
export const lakeName = x => { const en = named(x), n = tidy(x.name) || en; return !n || /\b(Lakes?|Lough|Loch|Reservoir|Sea|Bay|Channel)\b/.test(n) || n === en ? n : /\b(Lakes?|Dam|Reservoir|Lagoon)\b/.test(en) ? en : `Lake ${en}`; };
