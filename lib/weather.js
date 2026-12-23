'use strict';
/* weather from open-meteo (free, no key). Location = config.weather_city, or the
   city in your system timezone (Asia/Kuala_Lumpur → Kuala Lumpur). */

let geo = { key: '', val: null };
let memo = { at: 0, key: '', val: null, inflight: null };

function defaultCity() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  return (tz.split('/').pop() || '').replace(/_/g, ' ');
}

async function locate(city) {
  if (geo.key === city && geo.val) return geo.val;
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`, { signal: AbortSignal.timeout(8000) });
  const j = await r.json();
  const g = j.results && j.results[0];
  if (!g) throw new Error(`city not found: ${city}`);
  geo = { key: city, val: { name: g.name, country: g.country_code, lat: g.latitude, lon: g.longitude, tz: g.timezone } };
  return geo.val;
}

async function load(city) {
  const loc = await locate(city);
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.search = new URLSearchParams({
    latitude: loc.lat, longitude: loc.lon, timezone: 'auto', forecast_days: '5',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day,precipitation',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max',
  }).toString();
  const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`open-meteo ${r.status}`);
  const j = await r.json();
  const c = j.current;
  const nowIso = c.time;
  const hi = Math.max(0, j.hourly.time.findIndex((t) => t >= nowIso.slice(0, 13)));
  return {
    place: loc.name, country: loc.country,
    now: { temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, code: c.weather_code, wind: c.wind_speed_10m, day: !!c.is_day, rain: c.precipitation },
    hourly: j.hourly.time.slice(hi, hi + 24).map((t, i) => ({ hour: +t.slice(11, 13), temp: j.hourly.temperature_2m[hi + i], rain: j.hourly.precipitation_probability[hi + i], code: j.hourly.weather_code[hi + i] })),
    daily: j.daily.time.map((d, i) => ({ date: d, code: j.daily.weather_code[i], max: j.daily.temperature_2m_max[i], min: j.daily.temperature_2m_min[i], rain: j.daily.precipitation_probability_max[i], uv: j.daily.uv_index_max[i], sunrise: j.daily.sunrise[i].slice(11), sunset: j.daily.sunset[i].slice(11) })),
    at: Date.now(),
  };
}

async function status(cfg, force) {
  const city = cfg.weather_city || defaultCity();
  if (!force && memo.val && memo.key === city && Date.now() - memo.at < 15 * 60000) return memo.val;
  if (memo.inflight) return memo.inflight;
  memo.inflight = load(city).then((v) => { memo = { at: Date.now(), key: city, val: v, inflight: null }; return v; })
    .catch((e) => { memo.inflight = null; return memo.val && memo.key === city ? { ...memo.val, stale: e.message } : { error: e.message, place: city }; });
  return memo.inflight;
}

module.exports = { status };
