// Airport maps and likely taxi routes. Works on saved data only, with no DOM and no network.
// Map positions are metres east (x) and south (y) of the airport's reference point.

const unpack = d => { const o = []; let x = 0, y = 0; for (let i = 0; i < d.length; i += 2) o.push([x += d[i], y += d[i + 1]]); return o; };
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const nearest = (p, a, b) => { const l = gap(a, b) ** 2, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return { q, d: gap(p, q) }; };
const within = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

/** The saved file, opened out. Runways run from their first-named end to the other. */
export function readMap(raw) {
  return { runways: raw.r.map(([a, b, width, d]) => ({ ids: [a, b], width, pts: unpack(d) })), taxiways: raw.t.map(([ref, lane, d]) => ({ ref, lane: !!lane, pts: unpack(d) })),
    aprons: raw.a.map(unpack), blocks: raw.b.map(([name, d]) => ({ name, ring: unpack(d) })), gates: raw.g.map(([ref, x, y, term]) => ({ ref, x, y, term: term ?? '' })) };
}

/* ---------- gates ---------- */
const tidy = s => String(s ?? '').toUpperCase().replace(/\b(GATE|TERMINAL|CONCOURSE|PIER)\b|[^A-Z0-9]/g, '').replace(/^([A-Z]*)0+(?=\d)/, '$1');
const serves = (term, want) => !!term && !!want && (term === want || term.replace(/\D/g, '') !== '' && term.replace(/\D/g, '') === want.replace(/\D/g, '') && (/^\d+$/.test(want) || /^\d+$/.test(term)));
/** Finds a gate by name. Several terminals may share a number, so this can return a choice instead of an answer. */
export function findGate(map, name, terminal) {
  const want = tidy(name), term = tidy(terminal); if (!want) return { gate: null, options: [] };
  const [, letter, num] = want.match(/^([A-Z]*)(\d*)/), refs = map.gates.map(g => ({ g, r: tidy(g.ref) }));
  let hit = refs.filter(x => x.r === want).map(x => x.g);
  // "B12" may be mapped as gate 12 in concourse B, and "12" may be mapped as B12.
  if (!hit.length && letter && num) hit = refs.filter(x => x.r === num && x.g.term === letter).map(x => x.g);
  if (!hit.length && !letter && num) hit = refs.filter(x => x.r.replace(/^[A-Z]+/, '') === num && x.r !== num).map(x => x.g);
  const apart = l => l.some(g => gap([g.x, g.y], [l[0].x, l[0].y]) > 150);
  if (apart(hit) && term) { const own = hit.filter(g => serves(g.term, term)), open = hit.filter(g => !g.term); if (own.length) hit = own; else if (open.length) hit = open; }
  if (apart(hit)) return { gate: null, options: hit };
  if (hit.length) return { gate: hit[0], options: [] };
  // Not mapped: a close neighbour in the same row stands in for it, and the page says so.
  const row = num ? refs.map(x => ({ g: x.g, m: x.r.match(/^([A-Z]*)(\d+)/) })).filter(x => x.m && x.m[1] === letter && Math.abs(x.m[2] - num) <= 3 && (!term || !x.g.term || serves(x.g.term, term))).sort((a, b) => Math.abs(a.m[2] - num) - Math.abs(b.m[2] - num)).map(x => x.g) : [];
  return row.length && !row.some(g => gap([g.x, g.y], [row[0].x, row[0].y]) > 500) ? { gate: row[0], near: true, options: [] } : { gate: null, options: [] };
}

/** A gate worth showing. Flighty writes "--" while the airline has not given one. */
export const knownGate = g => /[a-z0-9]/i.test(g ?? '') ? g : null;
/** The gate for one end of a flight: the one the user picked for this gate name, if any, else the best match. */
export function pickGate(map, side, mine) {
  const found = findGate(map, side.gate, side.terminal), chosen = mine && side.gate && mine.name === side.gate && map.gates.find(q => q.x === mine.x && q.y === mine.y);
  return chosen ? { gate: chosen, options: found.options } : found;
}

/* ---------- closures ---------- */
/** Taxiways that the given notices close along their whole length. Part closures are left alone. */
export function closedTaxiways(notices) {
  const out = new Set();
  for (const n of notices) {
    // Read word by word. One pattern for the whole list can take minutes to give up on a long one, which froze the page.
    const words = String(n.raw ?? '').toUpperCase().match(/[A-Z0-9]+|[^\sA-Z0-9]/g) ?? [];
    for (let i = 0; i < words.length; i++) {
      if (!/^(TWYS?|TAXIWAYS?)$/.test(words[i])) continue;
      const refs = []; let k = i + 1, joined = true;
      for (; k < words.length; k++) { const w = words[k];
        if (/^(,|\/|&|AND)$/.test(w)) joined = true; else if (joined && /^(TWYS?|TAXIWAYS?)$/.test(w)) continue; else if (joined && /^[A-Z]{1,2}\d{0,2}$/.test(w)) { refs.push(w); joined = false; } else break; }
      if (/^(IS|ARE)$/.test(words[k])) k++;
      if (!joined && /^(CLSD|CLOSED)$/.test(words[k]) && !PART.test(words[k + 1] ?? '')) refs.forEach(r => out.add(r));
      i = k - 1;
    }
  }
  return out;
}
const PART = /^(BTN|BETWEEN|FM|FROM|TO|AT|N|S|E|W|NE|NW|SE|SW|NORTH|SOUTH|EAST|WEST|FOR|EXC|EXCEPT)$/;

/* ---------- the network ---------- */
const nets = new WeakMap();
function network(map) {
  if (nets.has(map)) return nets.get(map);
  const ids = new Map(), pos = [], adj = [], edges = [], rwyAt = new Map(), taxiAt = new Set();
  const node = p => { const k = `${p[0]},${p[1]}`; let i = ids.get(k); if (i === undefined) { ids.set(k, i = pos.length); pos.push(p); adj.push([]); } return i; };
  const add = (a, b, ref, lane, rwy) => { if (a === b) return; const len = gap(pos[a], pos[b]); for (const [u, v] of [[a, b], [b, a]]) { adj[u].push(edges.length); edges.push({ u, v, len, ref, lane, rwy }); } };
  for (const r of map.runways) { r.nodes = r.pts.map(node); for (const n of r.nodes) (rwyAt.get(n) ?? rwyAt.set(n, []).get(n)).push(r); for (let i = 1; i < r.nodes.length; i++) add(r.nodes[i - 1], r.nodes[i], '', false, r); }
  for (const t of map.taxiways) { const n = t.pts.map(node); n.forEach(i => taxiAt.add(i)); for (let i = 1; i < n.length; i++) add(n[i - 1], n[i], t.ref, t.lane, null); }
  const net = { pos, adj, edges, rwyAt, taxiAt }; nets.set(map, net); return net;
}

/** Places where an aircraft at this gate could join a taxi line. The nearest line on the gate's own side costs least. */
function joins(map, net, gate) {
  const p = [gate.x, gate.y], all = [], blocks = map.blocks.filter(b => b.ring.some(q => gap(p, q) < 700));
  for (let i = 0; i < net.edges.length; i += 2) { const e = net.edges[i]; if (e.rwy) continue; const n = nearest(p, net.pos[e.u], net.pos[e.v]); if (n.d < 450) all.push({ ...n, e }); }
  all.sort((a, b) => a.d - b.d); const out = [], limit = (all[0]?.d ?? 0) + 130;
  for (const j of all) { if (j.d > limit || out.length > 40) break;
    // Walls in the way mean the line is on the far side of the building.
    let walls = 0; for (let k = 1; k < 16; k++) { const q = [p[0] + (j.q[0] - p[0]) * k / 16, p[1] + (j.q[1] - p[1]) * k / 16]; if (blocks.some(b => within(q, b.ring))) walls += j.d / 16; }
    out.push({ ...j, cost: j.d * 4 + walls * 12 }); }
  return out;
}

const bend = (a, b, c) => { const d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])) * 180 / Math.PI; return d > 180 ? 360 - d : d; };
/** Extra metres that a corner is worth. Aircraft cannot turn back on themselves. */
const corner = d => d < 35 ? 0 : d < 80 ? 40 : d < 110 ? 120 : d < 135 ? 700 : 4000;

/**
 * The likely taxi route between a gate and one end of a runway.
 * kind 'dep' goes from the gate to where the runway starts; 'arr' goes from a plausible exit to the gate.
 */
export function taxiRoute(map, { gate, runway, kind, closed = new Set() }) {
  const net = network(map), rwy = map.runways.find(r => r.ids.includes(runway)); if (!rwy || !gate) return null;
  const chain = rwy.ids[0] === runway ? rwy.nodes : [...rwy.nodes].reverse(), P = net.pos, start = P[chain[0]], far = P[chain.at(-1)], L = gap(start, far), along = n => gap(start, P[n]);
  const ends = joins(map, net, gate); if (!ends.length) return null;
  const pos = [...P], extra = new Map(), edges = [...net.edges], link = (u, v, e) => { (extra.get(u) ?? extra.set(u, []).get(u)).push(edges.length); edges.push({ u, v, len: gap(pos[u], pos[v]), ref: e.ref, lane: e.lane, rwy: null }); };
  const stops = ends.map(j => { const n = pos.push(j.q) - 1; for (const m of [j.e.u, j.e.v]) kind === 'dep' ? link(n, m, j.e) : link(m, n, j.e); return { n, cost: j.cost }; });
  // Runway nodes where a taxiway joins, weighed by how good a place to start or leave the runway they are.
  const roll = Math.min(1900, L * .72), least = Math.min(1250, L * .5);
  const marks = chain.filter(n => net.taxiAt.has(n)).map(n => ({ n, at: along(n) })).filter(m => kind === 'dep' ? m.at < L * .75 : m.at >= least || m.at > L * .95)
    .map(m => ({ n: m.n, cost: kind === 'dep' ? m.at * 4 : m.at < roll ? (roll - m.at) * 2.5 : m.at - roll })); if (!marks.length) return null;
  const [from, to] = kind === 'dep' ? [stops, marks] : [marks, stops], goal = new Map(to.map(t => [t.n, t.cost]));
  const price = e => e.len * (e.rwy ? e.rwy === rwy ? 5 : 12 : e.lane ? 1.1 : 1) + (e.ref && closed.has(e.ref.toUpperCase()) ? 3000 + e.len * 20 : 0);

  const best = new Float64Array(edges.length).fill(Infinity), prev = new Int32Array(edges.length).fill(-1), heap = [];
  const push = (c, i) => { let k = heap.push([c, i]) - 1; while (k) { const q = k - 1 >> 1; if (heap[q][0] <= c) break; heap[k] = heap[q]; k = q; } heap[k] = [c, i]; };
  const pop = () => { const top = heap[0], x = heap.pop(); if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= x[0]) break; heap[k] = heap[c]; k = c; } heap[k] = x; } return top; };
  const out = n => [...(n < net.adj.length ? net.adj[n] : []), ...(extra.get(n) ?? [])], relax = (i, c, p) => { if (c < best[i]) { best[i] = c; prev[i] = p; push(c, i); } };
  const ahead = [far[0] - start[0], far[1] - start[1]];
  for (const s of from) for (const i of out(s.n)) { const e = edges[i]; if (kind === 'arr' && e.rwy === rwy) continue; const back = [pos[s.n][0] - ahead[0], pos[s.n][1] - ahead[1]]; relax(i, s.cost + price(e) + (kind === 'arr' ? corner(bend(back, pos[e.u], pos[e.v])) : 0), -1); }
  let end = null, total = Infinity;
  while (heap.length) {
    const [c, i] = pop(); if (c > best[i]) continue; if (c >= total) break; const e = edges[i], g = goal.get(e.v);
    if (g !== undefined && c + g < total) { total = c + g; end = i; }
    for (const j of out(e.v)) { const f = edges[j]; if (f.v === e.u) continue;
      const cross = !e.rwy && !f.rwy && net.rwyAt.has(e.v) ? 250 : 0; relax(j, c + price(f) + corner(bend(pos[e.u], pos[e.v], pos[f.v])) + cross, i); }
  }
  if (end === null) return null;
  const used = []; for (let i = end; i >= 0; i = prev[i]) used.unshift(edges[i]);
  const pts = [pos[used[0].u], ...used.map(e => pos[e.v])], metres = used.reduce((s, e) => s + e.len, 0), names = [], crosses = new Set(), follows = new Set();
  // Two junctions a little apart on a runway still make a crossing. Only a longer stretch counts as using the runway.
  const spell = i => { let a = i, b = i, d = used[i].len; while (used[a - 1]?.rwy === used[i].rwy) d += used[--a].len; while (used[b + 1]?.rwy === used[i].rwy) d += used[++b].len; return d; };
  used.forEach((e, i) => { if (e.rwy) (spell(i) < 300 && e.rwy !== rwy ? crosses : follows).add(e.rwy.ids.join('/')); else if (e.ref) { const l = names.at(-1); if (l?.ref === e.ref) l.len += e.len; else names.push({ ref: e.ref, len: e.len }); }
    const f = used[i + 1]; if (f && !e.rwy && !f.rwy) for (const r of net.rwyAt.get(e.v) ?? []) crosses.add(r.ids.join('/')); });
  // Short clips of a taxiway at a junction are not part of the instruction a crew would hear.
  const list = names.filter((n, i) => n.len > 45 || kind === 'dep' && i === names.length - 1 || kind === 'arr' && i === 0).map(n => n.ref).filter((r, i, a) => r !== a[i - 1]);
  const at = kind === 'dep' ? pts.at(-1) : pts[0], stop = kind === 'dep' ? pts[0] : pts.at(-1), dist = gap(start, at);
  return { pts, stand: [[gate.x, gate.y], stop], join: at, runway, kind, names: list, metres: Math.round(metres), minutes: Math.max(1, Math.round(metres / 7.5 / 60)), crosses: [...crosses], along: [...follows], share: dist / L,
    roll: kind === 'dep' ? [at, far] : [start, at], closed: [...new Set(used.filter(e => e.ref && closed.has(e.ref.toUpperCase())).map(e => e.ref))] };
}
