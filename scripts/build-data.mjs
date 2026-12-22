// Builds the offline airport database and coastline.
// Sources: OurAirports (public domain), Natural Earth via world-atlas (public domain).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as topo from 'topojson-client';
const require = createRequire(import.meta.url);
const tz = require('tz-lookup');
const BASE = 'https://davidmegginson.github.io/ourairports-data/';

function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  const head = rows.shift();
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
async function load(file, cache) {
  fs.mkdirSync('.cache', { recursive: true });
  const p = `.cache/${cache}`;
  if (!fs.existsSync(p)) fs.writeFileSync(p, await (await fetch(BASE + file)).text());
  return parseCSV(fs.readFileSync(p, 'utf8'));
}
const [airports, runways, freqs] = await Promise.all([
  load('airports.csv', 'airports.csv'), load('runways.csv', 'runways.csv'), load('airport-frequencies.csv', 'freqs.csv')]);

const group = rows => { const m = new Map(); for (const r of rows) (m.get(r.airport_ident) ?? m.set(r.airport_ident, []).get(r.airport_ident)).push(r); return m; };
const rw = group(runways), fq = group(freqs);
const KEEP = [[/ATIS/, 'ATIS'], [/^(CLD|CLNC|DEL|CLR|CLEAR)/, 'Delivery'], [/^(GND|GROUND)/, 'Ground'], [/^(TWR|TOWER)/, 'Tower'], [/^(DEP)/, 'Departure'], [/^(APP|A\/D|ARR)/, 'Approach']];
const out = [];
for (const a of airports) {
  const icao = a.icao_code || (/^[A-Z]{4}$/.test(a.gps_code) ? a.gps_code : '') || (/^[A-Z]{4}$/.test(a.ident) ? a.ident : '');
  if (!/^(large|medium|small)_airport$/.test(a.type) || !icao || !a.iata_code) continue;
  if (a.scheduled_service !== 'yes' && a.type === 'small_airport') continue;
  const lat = +(+a.latitude_deg).toFixed(4), lon = +(+a.longitude_deg).toFixed(4);
  const rs = (rw.get(a.ident) ?? []).filter(r => r.closed !== '1' && !/^H/.test(r.le_ident) && +r.length_ft > 1500).map(r => {
    const n = parseInt(r.le_ident); 
    // True heading when surveyed; otherwise approximate from the painted number (magnetic).
    const h = r.le_heading_degT ? Math.round(+r.le_heading_degT) : Number.isFinite(n) ? (n * 10) % 360 : null;
    return [r.le_ident, r.he_ident, +r.length_ft || 0, +r.width_ft || 0, h, r.surface?.slice(0, 4) ?? ''];
  }).filter(r => r[0] && r[4] !== null);
  const seen = new Set(), fs_ = [];
  for (const f of fq.get(a.ident) ?? []) {
    const k = KEEP.find(([re]) => re.test(f.type.toUpperCase())); if (!k) continue;
    const mhz = (+f.frequency_mhz).toFixed(3); if (mhz < 118 || mhz > 137 || seen.has(k[1] + mhz)) continue;
    seen.add(k[1] + mhz); if (fs_.filter(x => x[0] === k[1]).length < 4) fs_.push([k[1], mhz]);
  }
  out.push([icao, a.iata_code, a.name, a.municipality, a.iso_country, lat, lon, +a.elevation_ft || 0, tz(lat, lon), rs, fs_]);
}
out.sort((a, b) => a[0] < b[0] ? -1 : 1);
fs.writeFileSync('public/data/airports.json', JSON.stringify(out));

const land = topo.feature(...(() => { const w = require('world-atlas/land-50m.json'); return [w, w.objects.land]; })());
const rings = [];
for (const f of land.features ?? [land]) for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) {
  const r = poly[0]; const xs = r.map(p => p[0]), ys = r.map(p => p[1]);
  if ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) < 0.35) continue;
  const s = []; let last = null;
  for (const p of r) if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.28) { s.push(+p[0].toFixed(1), +p[1].toFixed(1)); last = p; }
  if (s.length > 7) rings.push(s);
}
fs.writeFileSync('public/data/land.json', JSON.stringify(rings));
console.log(out.length, 'airports', rings.length, 'coast rings');
