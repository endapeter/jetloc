// Builds the offline list of things to see from a window: cities, peaks, ranges, islands, lakes, seas.
// Source: Natural Earth 1:10m (public domain). Run `npm run build` afterwards.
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
async function load(path) {
  fs.mkdirSync('.cache', { recursive: true }); const file = `.cache/${path.split('/')[1]}.zip`;
  if (!fs.existsSync(file)) { const r = await fetch(`${BASE}${path}.zip`); if (!r.ok) throw new Error(`${path}: ${r.status}`); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); }
  const z = unzip(fs.readFileSync(file)), s = shapes(z.shp); return table(z.dbf).map((x, i) => ({ ...x, shape: s[i] })).filter(x => x.shape);
}

const KM = Math.PI / 180 * 6371, round = (n, k) => +n.toFixed(k);
// Signed area: outer rings run clockwise, holes the other way.
const area = r => { let s = 0; const k = Math.cos(r[0][0] * Math.PI / 180); for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += (b[1] - a[1]) * (b[0] + a[0]) / 2 * k; } return s * KM * KM; };
const middle = r => { let s = 0, x = 0, y = 0; const [y0, x0] = r[0]; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], c = (a[1] - x0) * (b[0] - y0) - (b[1] - x0) * (a[0] - y0); s += c; x += (a[1] + b[1] - 2 * x0) * c; y += (a[0] + b[0] - 2 * y0) * c; } return s ? [y0 + y / (3 * s), x0 + x / (3 * s)] : r[0]; };
const thin = (r, gap) => { const o = []; let last; for (const p of r) if (!last || Math.hypot(p[0] - last[0], (p[1] - last[1]) * Math.cos(p[0] * Math.PI / 180)) > gap) { o.push(p); last = p; } return o; };
const tidy = s => s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()).replace(/\b(Of|The|De|Al)\b/g, (c, _, i) => i ? c.toLowerCase() : c) : s;
// Two names are wrong or cut short in the source.
const FIX = { 'Enugu Nigeria': 'Niger Delta', Ahag: 'Ahaggar Mountains' };
const named = x => { const n = FIX[x.name_en] ?? tidy(x.name_en || x.name || '').replace(/\s*\(.*\)$/, ''); return n && n[0].toUpperCase() + n.slice(1); };
/** The source's English lake names are bare ("Erie"), so its usual names are used where they are English already. */
const lakeName = x => { const en = named(x), n = tidy(x.name) || en; return !n || /\b(Lakes?|Lough|Loch|Reservoir|Sea|Bay|Channel)\b/.test(n) || n === en ? n : /\b(Lakes?|Dam|Reservoir|Lagoon)\b/.test(en) ? en : `Lake ${en}`; };
// Drained in 2023, and mostly dried up.
const GONE = /^(Kakhovka Reservoir|South Aral Sea)$/;

// Nobody flies there, so Antarctica is left out.
const cold = x => { const p = typeof x.shape[0] === 'number' ? x.shape : x.shape[0][0]; return p[0] < -60; };
const [places, regions, heights, lakes, seas] = await Promise.all(['10m_cultural/ne_10m_populated_places', '10m_physical/ne_10m_geography_regions_polys', '10m_physical/ne_10m_geography_regions_elevation_points', '10m_physical/ne_10m_lakes', '10m_physical/ne_10m_geography_marine_polys'].map(p => load(p).then(l => l.filter(x => !cold(x)))));
const points = [], areas = [];
const add = (kind, name, p, size, rank, cc) => points.push([kind, name, round(p[0], 2), round(p[1], 2), size, rank, ...(cc ? [cc] : [])]);

for (const x of places) {
  const pop = +x.pop_max; if (+x.scalerank > 7 && pop < 1e5 || pop < 2e4 || /station|historic/i.test(x.featurecla)) continue;
  add('city', named(x), x.shape, Math.round(pop / 1000), +x.scalerank, /^[A-Z]{2}$/.test(x.iso_a2) ? x.iso_a2 : '');
}
for (const x of heights) if (x.featurecla === 'mountain' && +x.elevation >= 1200 && named(x)) add('peak', named(x), x.shape, Math.round(+x.elevation), +x.scalerank);

const KIND = { 'Range/mtn': 'range', Island: 'island', 'Island group': 'islands', Desert: 'desert', Plateau: 'plateau', Delta: 'delta', 'Pen/cape': 'peninsula', Peninsula: 'peninsula' };
/** Small shapes become a point with a width in km. Large ones keep a rough outline. */
function shape(kind, x, small, gap) {
  const name = kind === 'lake' ? lakeName(x) : named(x), rank = +x.scalerank; if (!name || GONE.test(name)) return;
  const rings = x.shape.map(r => [r, area(r)]).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]); if (!rings.length) return;
  const wide = Math.round(2 * Math.sqrt(rings.reduce((s, r) => s + r[1], 0) / Math.PI));
  if (wide < small) { if (wide >= 4) add(kind, name, middle(rings[0][0]), wide, rank); return; }
  const keep = rings.filter(r => r[1] > rings[0][1] * .02).slice(0, 12).map(r => thin(r[0], gap).flatMap(p => [round(p[0], 1), round(p[1], 1)])).filter(r => r.length > 6);
  if (keep.length) areas.push([kind, name, rank, keep]);
}
// The broadest regions, such as a whole archipelago or subcontinent, are too big to be something you spot.
const vast = x => +x.scalerank <= 1 && /^(Pen|Island group|Plateau)/.test(x.featurecla) && !/^Hawai/.test(named(x));
for (const x of regions) if (KIND[x.featurecla] && !vast(x)) shape(KIND[x.featurecla], x, 50, .3);
for (const x of lakes) if (+x.scalerank <= 7) shape('lake', x, 50, .15);
for (const x of seas) if (!/generic|river|reef/.test(x.featurecla)) shape(/strait|channel/.test(x.featurecla) ? 'strait' : x.featurecla === 'ocean' ? 'ocean' : 'sea', x, 0, .4);
fs.writeFileSync('public/data/sights.json', JSON.stringify({ points, areas }));
const count = l => JSON.stringify(l.reduce((o, x) => ({ ...o, [x[0]]: (o[x[0]] ?? 0) + 1 }), {}));
console.log(count(points), count(areas), fs.statSync('public/data/sights.json').size, 'bytes');
