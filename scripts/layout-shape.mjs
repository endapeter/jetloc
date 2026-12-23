// Turns raw map features into the small per-airport files that the app draws and routes on.
// Positions become whole metres east and south of the airport's reference point, stored as steps from the point before.
const M = 111195;

export function inRing([x, y], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [d, e] = ring[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c; }
  return c;
}
const nearest = ([x, y], [a, b], [c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2, t = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0, p = [a + (c - a) * t, b + (d - b) * t]; return { p, t, d: Math.hypot(p[0] - x, p[1] - y) }; };
const toRing = (p, ring) => { let m = Infinity; for (let i = 1; i < ring.length; i++) m = Math.min(m, nearest(p, ring[i - 1], ring[i]).d); return m; };
const area = r => Math.abs(r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0)) / 2;

/** Drops points that lie within tol of the line, but never the ones marked as junctions. */
export function simplify(pts, tol, keep = () => false) {
  const on = pts.map((p, i) => i === 0 || i === pts.length - 1 || keep(p));
  const cut = (a, b) => { let m = tol, k = -1; for (let i = a + 1; i < b; i++) { const { d } = nearest(pts[i], pts[a], pts[b]); if (d > m) { m = d; k = i; } } if (k > 0) { on[k] = true; cut(a, k); cut(k, b); } };
  const fixed = on.flatMap((v, i) => v ? [i] : []); for (let i = 1; i < fixed.length; i++) cut(fixed[i - 1], fixed[i]);
  return pts.filter((_, i) => on[i]);
}
const pack = pts => { let a = 0, b = 0; const o = []; for (const [x, y] of pts) { const X = Math.round(x), Y = Math.round(y); if (o.length && X === a && Y === b) continue; o.push(X - a, Y - b); a = X; b = Y; } return o; };

const pad = id => id.replace(/^(\d)(?!\d)/, '0$1');
const refs = s => (s ?? '').toUpperCase().split(/[\/;,\s-]+/).filter(x => /^\d{1,2}[LCRTW]?$/.test(x)).map(pad);
const turn = (a, b) => Math.abs(((a - b) % 180 + 270) % 180 - 90);
const heading = (a, b) => (Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI + 360) % 360;
const DEAD = t => ['disused', 'abandoned', 'construction', 'proposed', 'demolished', 'razed'].some(k => t[k] === 'yes' || t[`${k}:aeroway`]) || t.access === 'no' && t.disused;

/** Joins the runway pieces that lie on one line, then names each line from the airport database. */
function runways(ways, known) {
  const groups = [];
  for (const w of [...ways].sort((a, b) => b.len - a.len)) {
    const g = groups.find(g => turn(g.hdg, w.hdg) < 4 && w.pts.every(p => { const [a, b] = [g.pts[0], g.pts.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L < 25; }));
    if (g) { g.all.push(...w.pts); w.refs.forEach(r => g.refs.add(r)); g.width ||= w.width; } else groups.push({ ...w, all: [...w.pts], refs: new Set(w.refs) });
  }
  const out = [], free = new Set(groups);
  const take = (g, [le, he, len, wide, h]) => {
    free.delete(g); const u = [Math.sin(h * Math.PI / 180), -Math.cos(h * Math.PI / 180)], pos = p => p[0] * u[0] + p[1] * u[1];
    const pts = [...g.all].sort((a, b) => pos(a) - pos(b)); out.push([le, he, Math.round(g.width || wide * .3048 || 45), pts]);
  };
  const long = g => { const [a, b] = [g.pts[0], g.pts.at(-1)]; return Math.max(...g.all.map(p => Math.hypot(p[0] - a[0], p[1] - a[1])), ...g.all.map(p => Math.hypot(p[0] - b[0], p[1] - b[1]))); };
  const left = known.filter(k => { const g = [...free].find(g => (g.refs.has(pad(k[0])) || g.refs.has(pad(k[1]))) && turn(g.hdg, k[4]) < 25); if (g) take(g, k); return !g; });
  // Renumbered or unnamed runways are matched by direction, but only when there is no doubt which is which.
  for (const k of left) { const c = [...free].filter(g => turn(g.hdg, k[4]) < 14 && long(g) > k[2] * .3048 * .7 && long(g) < k[2] * .3048 * 1.4), rivals = left.filter(o => turn(o[4], k[4]) < 14); if (c.length === 1 && rivals.length === 1) take(c[0], k); }
  return out;
}

/** Closes the small gaps where a taxiway was drawn a little short of the line it meets. */
function join(lines, gap) {
  const key = p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`, use = new Map(), up = new Map(), root = k => { while (up.get(k) !== k) { up.set(k, up.get(up.get(k))); k = up.get(k); } return k; };
  for (const l of lines) for (const p of l.pts) { const k = key(p); use.set(k, (use.get(k) ?? 0) + 1); if (!up.has(k)) up.set(k, k); }
  for (const l of lines) for (let i = 1; i < l.pts.length; i++) up.set(root(key(l.pts[i - 1])), root(key(l.pts[i])));
  for (const l of lines) for (const end of [0, l.pts.length - 1]) {
    const p = l.pts[end], k = key(p); if (use.get(k) > 1) continue; let best = null;
    for (const m of lines) if (m !== l) for (let i = 1; i < m.pts.length; i++) { const q = nearest(p, m.pts[i - 1], m.pts[i]); if (q.d < (best?.d ?? gap) && root(key(m.pts[i])) !== root(k)) best = { ...q, m, i }; }
    if (!best) continue;
    const at = best.t < .02 ? best.m.pts[best.i - 1] : best.t > .98 ? best.m.pts[best.i] : best.p;
    if (at === best.p) { best.m.pts.splice(best.i, 0, at); up.set(key(at), root(key(best.m.pts[best.i - 1]))); }
    if (end) l.pts.push(at); else l.pts.unshift(at); up.set(root(k), root(key(at))); use.set(key(at), 2);
  }
  return lines;
}

export function assemble(airports, infra, buildings) {
  const grid = new Map(), cell = (la, lo) => `${Math.floor(la * 10)},${Math.floor(lo * 10)}`, first = r => { let p = r.p; while (Array.isArray(p[0])) p = p[0]; return p; };
  const put = (r, kind) => { const [lo, la] = first(r), k = cell(la, lo); (grid.get(k) ?? grid.set(k, []).get(k)).push({ ...r, kind, at: [lo, la] }); };
  const fields = []; for (const r of infra) if (/airport$/.test(r.c)) { if (r.g !== 'Point' && r.g !== 'LineString') fields.push(r); } else put(r, 'infra'); for (const r of buildings) put(r, 'building');
  const byCode = new Map(); for (const r of fields) for (const c of [r.t.icao, r.t.iata]) if (c) (byCode.get(c) ?? byCode.set(c, []).get(c)).push(r);
  const out = {};
  for (const a of airports) {
    const kx = M * Math.cos(a.lat * Math.PI / 180), P = ([lo, la]) => [(lo - a.lon) * kx, (a.lat - la) * M];
    const local = []; for (let i = -1; i <= 1; i++) for (let j = -2; j <= 2; j++) local.push(...grid.get(cell(a.lat + i * .1, a.lon + j * .1)) ?? []);
    const shape = (byCode.get(a.icao) ?? byCode.get(a.iata) ?? []).flatMap(r => r.g === 'MultiPolygon' ? r.p.map(x => x[0]) : [r.p[0]]).map(r => r.map(P)).filter(r => r.some(p => Math.hypot(...p) < 12000));
    const others = airports.filter(o => o !== a && Math.abs(o.lat - a.lat) < .15 && Math.abs(o.lon - a.lon) < .3).map(o => P([o.lon, o.lat]));
    const mine = r => { const p = P(r.at); if (shape.length) return shape.some(s => inRing(p, s) || toRing(p, s) < 120); const d = Math.hypot(...p); return d < 3500 && others.every(o => Math.hypot(o[0] - p[0], o[1] - p[1]) > d); };
    const here = local.filter(r => r.kind === 'infra' && !DEAD(r.t) && mine(r)), kind = (...c) => here.filter(r => c.includes(r.c) && r.g === 'LineString');
    const raw = kind('runway').map(r => { const pts = r.p.map(P), a = pts[0], b = pts.at(-1); return { pts, len: Math.hypot(b[0] - a[0], b[1] - a[1]), hdg: heading(a, b), refs: refs(r.t.ref ?? r.n), width: parseFloat(r.t.width) || 0 }; }).filter(w => w.len > 60);
    const rw = runways(raw, a.rwy.filter(k => k[4] != null && k[1])); if (!rw.length) continue;
    const tw = kind('taxiway', 'taxilane').map(r => ({ ref: (r.t.ref ?? '').trim().slice(0, 14), lane: r.c === 'taxilane', pts: r.p.map(P) })); if (!tw.length) continue;
    const lines = join([...rw.map(r => ({ pts: r[3], rwy: true })), ...tw], 25);
    const count = new Map(), key = p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`; for (const l of lines) for (const p of l.pts) count.set(key(p), (count.get(key(p)) ?? 0) + 1);
    for (const l of lines) l.pts = simplify(l.pts, l.rwy ? 3 : 1.6, p => count.get(key(p)) > 1);
    const gates = new Map(); for (const r of here) if (r.c === 'airport_gate') { const [x, y] = P(r.p); for (const ref of (r.t.ref ?? '').split(/[;,]/).map(s => s.trim().toUpperCase()).filter(s => s && s.length < 9)) if (![...gates.values()].some(g => g[0] === ref && Math.hypot(g[1] - x, g[2] - y) < 60)) gates.set(`${ref}|${x}|${y}`, [ref, Math.round(x), Math.round(y)]); }
    const g = [...gates.values()], near = local.filter(r => r.kind === 'building' && !/hotel|parking|hangar|office|retail|house|apartments|train_station|warehouse/.test(r.c ?? '') && Math.hypot(...P(r.at)) < 9000);
    const blocks = near.flatMap(r => (r.g === 'MultiPolygon' ? r.p.map(x => x[0]) : [r.p[0]]).map(ring => ({ name: r.n ?? '', ring: ring.map(P) }))).filter(b => area(b.ring) > 700 && g.some(q => inRing([q[1], q[2]], b.ring) || toRing([q[1], q[2]], b.ring) < 14));
    // A gate belongs to the terminal whose name is on its building, or failing that on the closest named one.
    const term = b => b.name.match(/\b(?:Terminal|Concourse|Pier|Satellite|Aérogare)s?\s+([A-Z]|\d{1,2}[A-Z]?)\b/i)?.[1]?.toUpperCase() ?? b.name.match(/^T(\d[A-Z]?)\b/)?.[1] ?? '';
    const named = blocks.filter(term); for (const q of g) { const p = [q[1], q[2]], b = named.map(b => ({ b, d: inRing(p, b.ring) ? 0 : toRing(p, b.ring) })).sort((x, y) => x.d - y.d)[0]; if (b && b.d < 250) q.push(term(b.b)); }
    const aprons = here.filter(r => r.c === 'apron').flatMap(r => r.g === 'MultiPolygon' ? r.p.map(x => x[0]) : [r.p[0]]).map(r => r.map(P)).filter(r => area(r) > 1500);
    out[a.icao] = { r: lines.filter(l => l.rwy).map((l, i) => [rw[i][0], rw[i][1], rw[i][2], pack(l.pts)]), t: lines.filter(l => !l.rwy).map(l => [l.ref, +l.lane, pack(l.pts)]).filter(l => l[2].length > 2), a: aprons.map(r => pack(simplify(r, 4))).filter(r => r.length > 6), b: blocks.map(b => [b.name.slice(0, 60), pack(simplify(b.ring, 2.5))]), g };
  }
  return out;
}
