import { json, fail, getJSON, cached } from '../_lib.js';
export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const reg = (q.get('reg') ?? '').toUpperCase(), callsign = (q.get('callsign') ?? '').toUpperCase();
  if (reg ? !/^[A-Z0-9-]{3,10}$/.test(reg) : !/^[A-Z0-9]{3,8}$/.test(callsign)) return fail(400, 'bad_reg', 'Give a registration or callsign.');
  return cached(ctx, `aircraft/${reg || callsign}`, 30, async () => {
    // adsb.lol often rate-limits Cloudflare's shared addresses. That is reported to the app, not hidden.
    let live, failed = [];
    try { live = (await getJSON(`https://api.adsb.lol/v2/${reg ? `reg/${reg}` : `callsign/${callsign}`}`))?.ac?.[0] ?? null; } catch (e) { failed.push(e.message); }
    const id = reg || live?.r;
    const info = id && /^[A-Z0-9-]{3,10}$/.test(id) ? await getJSON(`https://api.adsbdb.com/v0/aircraft/${id}`).then(r => r?.response?.aircraft ?? null).catch(() => null) : null;
    return json({ fetched: Date.now(), reachable: live !== undefined, failed,
      live: live && Number.isFinite(live.lat) ? { reg: live.r ?? null, type: live.t ?? null, callsign: live.flight?.trim() ?? null, lat: live.lat, lon: live.lon, alt: live.alt_baro, gs: live.gs, track: live.track, vs: live.baro_rate ?? null, seen: Date.now() - (live.seen_pos ?? 0) * 1000 } : null,
      info: info && { reg: info.registration, type: `${info.manufacturer} ${info.type}`, icaoType: info.icao_type, hex: info.mode_s, owner: info.registered_owner, photo: /^https:\/\//.test(info.url_photo_thumbnail ?? '') ? info.url_photo_thumbnail : null } });
  });
}
