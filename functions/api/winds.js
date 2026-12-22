import { json, fail, getJSON, cached } from '../_lib.js';
const LEVELS = [300, 250, 200];
/** Forecast winds and temperatures aloft at points along the route, from Open-Meteo. */
export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams, pts = (q.get('pts') ?? '').split(';').map(p => p.split(',').map(Number)).filter(p => p.length === 2 && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  const from = q.get('from') ?? '', to = q.get('to') ?? '', D = /^\d{4}-\d{2}-\d{2}$/;
  if (!pts.length || pts.length > 12 || !D.test(from) || !D.test(to)) return fail(400, 'bad_request', 'Need points and dates.');
  const vars = LEVELS.flatMap(l => [`wind_speed_${l}hPa`, `wind_direction_${l}hPa`, `temperature_${l}hPa`]);
  try {
    return await cached(ctx, `winds/${pts.join(';')}/${from}/${to}`, 1800, async () => {
      const r = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0])}&longitude=${pts.map(p => p[1])}&hourly=${vars}&wind_speed_unit=kn&timeformat=unixtime&start_date=${from}&end_date=${to}`);
      const points = (Array.isArray(r) ? r : [r]).map((p, i) => ({ lat: pts[i][0], lon: pts[i][1], time: p.hourly.time.map(t => t * 1e3), levels: Object.fromEntries(LEVELS.map(l => [l, { spd: p.hourly[`wind_speed_${l}hPa`], dir: p.hourly[`wind_direction_${l}hPa`], temp: p.hourly[`temperature_${l}hPa`] }])) }));
      return json({ fetched: Date.now(), points });
    });
  } catch (e) { return fail(502, 'upstream', e.message); }
}
