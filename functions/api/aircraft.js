import { json, fail, getJSON, cached } from '../_lib.js';
export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const reg = (q.get('reg') ?? '').toUpperCase(), callsign = (q.get('callsign') ?? '').toUpperCase();
  if (reg ? !/^[A-Z0-9-]{3,10}$/.test(reg) : !/^[A-Z0-9]{3,8}$/.test(callsign)) return fail(400, 'bad_reg', 'Give a registration or callsign.');
  return cached(ctx, `aircraft/${reg || callsign}`, 30, async () => {
    // Two community ADS-B networks with the same format; the second covers for the first.
    const sources = reg ? [`https://api.adsb.lol/v2/reg/${reg}`, `https://opendata.adsb.fi/api/v2/registration/${reg}`] : [`https://api.adsb.lol/v2/callsign/${callsign}`, `https://opendata.adsb.fi/api/v2/callsign/${callsign}`];
    let live, failed = [];
    for (const u of sources) { try { live = (await getJSON(u, { timeout: 6000 }))?.ac?.[0] ?? null; if (live) break; } catch (e) { failed.push(e.message); } }
    const id = reg || live?.r;
    const info = id && /^[A-Z0-9-]{3,10}$/.test(id) ? await getJSON(`https://api.adsbdb.com/v0/aircraft/${id}`).then(r => r?.response?.aircraft ?? null).catch(() => null) : null;
    return json({ fetched: Date.now(), reachable: live !== undefined, failed,
      live: live && Number.isFinite(live.lat) ? { reg: live.r ?? null, type: live.t ?? null, callsign: live.flight?.trim() ?? null, lat: live.lat, lon: live.lon, alt: live.alt_baro, gs: live.gs, track: live.track, vs: live.baro_rate ?? null, seen: Date.now() - (live.seen_pos ?? 0) * 1000 } : null,
      info: info && { reg: info.registration, type: `${info.manufacturer} ${info.type}`, icaoType: info.icao_type, hex: info.mode_s, owner: info.registered_owner, photo: /^https:\/\//.test(info.url_photo_thumbnail ?? '') ? info.url_photo_thumbnail : null } });
  });
}
