import { json, fail, get, getJSON, cached } from '../_lib.js';

/** Position sources in the order they are tried. Both describe an aircraft in the readsb format. */
const sources = env => [
  ...(env?.FLYITALYADSB_KEY ? [{ base: 'https://api.flyitalyadsb.com/v2', headers: { 'x-api-key': env.FLYITALYADSB_KEY } }] : []),
  // adsb.lol needs no key, but often rate-limits Cloudflare's shared addresses.
  { base: 'https://api.adsb.lol/v2', headers: {} },
];

async function ask(source, path) {
  const r = await get(`${source.base}/${path}`, { headers: source.headers, timeout: 6000 }), body = await r.json().catch(() => null);
  if (r.ok && Array.isArray(body?.ac)) return body.ac;
  // FlyItalyADSB sends a single match on its own, not in a list.
  if (r.ok && body?.hex) return [body];
  // FlyItalyADSB answers 404 "not found" when it simply cannot see the aircraft right now.
  if (r.status === 404 && body?.error === 'not found') return [];
  throw new Error(`${new URL(source.base).hostname} answered ${r.ok ? 'in an unknown format' : r.status}`);
}

/** `live` stays undefined when no source answered, and is null when one answered but cannot see the aircraft. */
async function position(env, path) {
  let live; const failed = [];
  for (const s of sources(env)) {
    try {
      const found = (await ask(s, path)).find(a => Number.isFinite(a.lat) && Number.isFinite(a.lon));
      live = found ?? live ?? null;
      if (found) break;
    } catch (e) { failed.push(e.message); }
  }
  return { live, failed };
}

export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const reg = (q.get('reg') ?? '').toUpperCase(), callsign = (q.get('callsign') ?? '').toUpperCase();
  if (reg ? !/^[A-Z0-9-]{3,10}$/.test(reg) : !/^[A-Z0-9]{3,8}$/.test(callsign)) return fail(400, 'bad_reg', 'Give a registration or callsign.');
  return cached(ctx, `aircraft/${reg || callsign}`, 30, async () => {
    // Refusals are reported to the app, not hidden.
    const { live, failed } = await position(ctx.env, reg ? `reg/${reg}` : `callsign/${callsign}`);
    const id = reg || live?.r;
    const info = id && /^[A-Z0-9-]{3,10}$/.test(id) ? await getJSON(`https://api.adsbdb.com/v0/aircraft/${id}`).then(r => r?.response?.aircraft ?? null).catch(() => null) : null;
    return json({ fetched: Date.now(), reachable: live !== undefined, failed,
      live: live ? { reg: live.r ?? null, type: live.t ?? null, callsign: live.flight?.trim() ?? null, lat: live.lat, lon: live.lon, alt: live.alt_baro ?? live.alt_geom ?? null, gs: live.gs, track: live.track, vs: live.baro_rate ?? null, seen: Date.now() - (live.seen_pos ?? 0) * 1000 } : null,
      info: info && { reg: info.registration, type: `${info.manufacturer} ${info.type}`, icaoType: info.icao_type, hex: info.mode_s, owner: info.registered_owner, photo: /^https:\/\//.test(info.url_photo_thumbnail ?? '') ? info.url_photo_thumbnail : null } });
  });
}
