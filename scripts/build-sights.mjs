// Builds the offline list of things to see from a window: cities, peaks, ranges, islands, lakes, seas.
// Source: Natural Earth 1:10m (public domain). Run `npm run build` afterwards.
import fs from 'node:fs';
import { load, named, lakeName } from './natural-earth.mjs';

const KM = Math.PI / 180 * 6371, round = (n, k) => +n.toFixed(k);
// Signed area: outer rings run clockwise, holes the other way.
const area = r => { let s = 0; const k = Math.cos(r[0][0] * Math.PI / 180); for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += (b[1] - a[1]) * (b[0] + a[0]) / 2 * k; } return s * KM * KM; };
const middle = r => { let s = 0, x = 0, y = 0; const [y0, x0] = r[0]; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], c = (a[1] - x0) * (b[0] - y0) - (b[1] - x0) * (a[0] - y0); s += c; x += (a[1] + b[1] - 2 * x0) * c; y += (a[0] + b[0] - 2 * y0) * c; } return s ? [y0 + y / (3 * s), x0 + x / (3 * s)] : r[0]; };
const thin = (r, gap) => { const o = []; let last; for (const p of r) if (!last || Math.hypot(p[0] - last[0], (p[1] - last[1]) * Math.cos(p[0] * Math.PI / 180)) > gap) { o.push(p); last = p; } return o; };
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
