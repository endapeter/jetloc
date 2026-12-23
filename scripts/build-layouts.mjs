// Builds one small map file per airport: runways, taxiways, aprons, gates and terminal outlines.
// Source: Overture Maps, which copies OpenStreetMap (ODbL). Nothing here runs in the app.
// Downloads are kept in .cache, so a second run only repeats the drawing-up. Pass a release name to pick one.
import fs from 'node:fs';
import zlib from 'node:zlib';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { assemble } from './layout-shape.mjs';

const HOST = 'https://overturemaps-us-west-2.s3.amazonaws.com/', OUT = 'public/data/layouts';
const compressors = { ZSTD: d => zlib.zstdDecompressSync(d) };

async function retry(fn) { for (let i = 0; ; i++) try { return await fn(); } catch (e) { if (i > 5) throw e; await new Promise(ok => setTimeout(ok, 500 * 2 ** i)); } }
async function list(prefix) {
  const out = []; let token = '';
  do {
    const x = await retry(async () => (await fetch(`${HOST}?list-type=2&prefix=${prefix}${token && `&continuation-token=${encodeURIComponent(token)}`}`, { signal: AbortSignal.timeout(30000) })).text());
    out.push(...[...x.matchAll(/<Key>([^<]+\.parquet)<\/Key>.*?<Size>(\d+)/gs)].map(m => ({ key: m[1], size: +m[2] })));
    token = x.match(/<NextContinuationToken>([^<]+)/)?.[1] ?? '';
  } while (token);
  return out;
}
const remote = ({ key, size }) => ({ byteLength: size, slice: (a, b = size) => retry(async () => { const r = await fetch(HOST + key, { headers: { range: `bytes=${a}-${b - 1}` }, signal: AbortSignal.timeout(60000) }); if (r.status !== 206) throw new Error(`${key} answered ${r.status}`); return r.arrayBuffer(); }) });

/* ---------- worker: read the parts of a file that lie near one of the given boxes ---------- */
if (!isMainThread) {
  const { boxes, kind } = workerData;
  const near = (x0, y0, x1, y1) => boxes.some(b => x0 <= b[2] && x1 >= b[0] && y0 <= b[3] && y1 >= b[1]);
  const infra = kind === 'infrastructure', want = r => infra ? /^(runway|taxiway|taxilane|apron|airport_gate|stopway)$|airport$/.test(r.class ?? '') : true;
  const columns = infra ? ['class', 'source_tags', 'names', 'bbox', 'geometry'] : ['class', 'subtype', 'names', 'bbox', 'geometry'];
  const one = async item => {
    const file = remote(item), metadata = await parquetMetadataAsync(file), out = []; let row = 0;
    for (const g of metadata.row_groups) {
      const s = {}, rowStart = row, rowEnd = row += Number(g.num_rows);
      for (const c of g.columns) if (c.meta_data.path_in_schema[0] === 'bbox') s[c.meta_data.path_in_schema[1]] = c.meta_data.statistics;
      if (!near(s.xmin.min_value, s.ymin.min_value, s.xmax.max_value, s.ymax.max_value)) continue;
      const read = columns => parquetReadObjects({ file, metadata, rowStart, rowEnd, columns, compressors });
      // The geometry column is by far the largest, so look first whether anything here is wanted.
      const first = await read(['class', 'bbox']);
      const big = b => (b.xmax - b.xmin) * (b.ymax - b.ymin) * 111195 ** 2 * Math.cos(b.ymin * Math.PI / 180) > 900;
      const keep = first.map(r => want(r) && (infra || big(r.bbox)) && near(r.bbox.xmin, r.bbox.ymin, r.bbox.xmax, r.bbox.ymax));
      if (!keep.some(Boolean)) continue;
      (await read(columns)).forEach((r, i) => { if (!keep[i]) return;
        const t = Array.isArray(r.source_tags) ? Object.fromEntries(r.source_tags.map(e => [e.key, e.value])) : r.source_tags ?? {};
        out.push({ c: r.class, s: r.subtype, n: r.names?.primary, t, g: r.geometry.type, p: r.geometry.coordinates }); });
    }
    return out;
  };
  parentPort.on('message', async item => { const rows = await one(item); parentPort.postMessage(rows.map(r => JSON.stringify(r, (k, v) => typeof v === 'bigint' ? Number(v) : v)).join('\n')); });
}

async function scan(release, kind, boxes) {
  const path = `.cache/overture-${release}-${kind}.ndjson`;
  if (!fs.existsSync(path)) {
    const queue = await list(`release/${release}/theme=${kind === 'building' ? 'buildings' : 'base'}/type=${kind}/`), total = queue.length, out = fs.openSync(`${path}.part`, 'w'); let done = 0;
    await Promise.all(Array.from({ length: Math.min(total, os.availableParallelism() * 4) }, () => new Promise((ok, no) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { boxes, kind } }), next = () => { const q = queue.shift(); if (q) w.postMessage(q); else { w.terminate(); ok(); } };
      w.on('error', no); w.on('message', text => { if (text) fs.writeSync(out, `${text}\n`); if (++done % 16 === 0 || done === total) console.log(kind, done, 'of', total); next(); }); next();
    })));
    fs.closeSync(out); fs.renameSync(`${path}.part`, path);
  }
  const rows = []; let rest = '';
  for await (const chunk of fs.createReadStream(path, 'utf8')) { const l = (rest + chunk).split('\n'); rest = l.pop(); for (const x of l) if (x) rows.push(JSON.parse(x)); }
  return rows;
}

if (isMainThread) {
  fs.mkdirSync('.cache', { recursive: true });
  const release = process.argv[2] ?? (await (await fetch(`${HOST}?list-type=2&prefix=release/&delimiter=/`)).text()).match(/release\/([\d.-]+)\//g).at(-1).split('/')[1];
  console.log('Overture release', release);
  const airports = JSON.parse(fs.readFileSync('public/data/airports.json')).map(a => ({ icao: a[0], iata: a[1], lat: a[5], lon: a[6], rwy: a[9] }));
  const box = (lat, lon, m) => { const y = m / 111195, x = y / Math.max(.1, Math.cos(lat * Math.PI / 180)); return [lon - x, lat - y, lon + x, lat + y]; };
  const infra = await scan(release, 'infrastructure', airports.map(a => box(a.lat, a.lon, 9000)));
  const gates = infra.filter(r => r.c === 'airport_gate' && r.g === 'Point'), cells = new Map();
  for (const { p: [lon, lat] } of gates) cells.set(`${Math.round(lat / .01)},${Math.round(lon / .01)}`, box(lat, lon, 1200));
  const buildings = await scan(release, 'building', [...cells.values()]);
  console.log(infra.length, 'airport features,', gates.length, 'gates,', buildings.length, 'larger buildings near gates');
  const maps = assemble(airports, infra, buildings);
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  let bytes = 0; const hash = createHash('sha256'), names = Object.keys(maps).sort();
  for (const k of names) { const s = JSON.stringify(maps[k]); bytes += s.length; hash.update(s); fs.writeFileSync(`${OUT}/${k}.json`, s); }
  fs.writeFileSync('public/data/layouts.json', JSON.stringify({ release, v: hash.digest('hex').slice(0, 10), icao: names }));
  console.log(names.length, 'maps,', (bytes / 1e6).toFixed(1), 'MB');
}
