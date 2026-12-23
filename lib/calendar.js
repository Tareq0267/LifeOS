'use strict';
/* calendar from iCal (.ics) links — Google Calendar's "secret address in iCal format",
   Outlook's published calendar, Apple/Proton/etc. No OAuth needed.
   Handles timezones, all-day events, and the common RRULE shapes. */

const DAY = 864e5;
let memo = { at: 0, key: '', val: null, inflight: null };

/* ── timezone math without libraries ── */
const dtfCache = new Map();
function tzOffset(utcMs, tz) {
  let f = dtfCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { f = null; }
    dtfCache.set(tz, f);
  }
  if (!f) return null;
  const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
}
function zoned(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo, d, h, mi, s);
  const o1 = tzOffset(guess, tz);
  if (o1 == null) return new Date(y, mo, d, h, mi, s).getTime();   // unknown zone → local
  const o2 = tzOffset(guess - o1, tz);
  return guess - (o2 == null ? o1 : o2);
}

/** parse "20260913T090000Z" / "20260913T090000" (+TZID) / "20260913" */
function parseDT(value, params) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return { t: new Date(+y, +mo - 1, +d).getTime(), allDay: true };
  if (z) return { t: Date.UTC(+y, +mo - 1, +d, +h, +mi, +s), allDay: false };
  if (params.TZID) return { t: zoned(+y, +mo - 1, +d, +h, +mi, +s, params.TZID.replace(/^"|"$/g, '')), allDay: false };
  return { t: new Date(+y, +mo - 1, +d, +h, +mi, +s).getTime(), allDay: false };
}

function parseICS(text, calName) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') { if (ev && ev.start) events.push(ev); ev = null; continue; }
    if (!ev) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const head = line.slice(0, idx), value = line.slice(idx + 1);
    const [name, ...ps] = head.split(';');
    const params = Object.fromEntries(ps.map((p) => p.split('=')));
    const unescape = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
    switch (name) {
      case 'DTSTART': ev.start = parseDT(value, params); break;
      case 'DTEND': ev.end = parseDT(value, params); break;
      case 'DURATION': ev.duration = value; break;
      case 'SUMMARY': ev.title = unescape(value); break;
      case 'LOCATION': ev.location = unescape(value); break;
      case 'STATUS': ev.status = value; break;
      case 'RRULE': ev.rrule = Object.fromEntries(value.split(';').map((p) => p.split('='))); break;
      case 'EXDATE': for (const v of value.split(',')) { const d = parseDT(v, params); if (d) ev.exdates.push(d.t); } break;
      case 'RECURRENCE-ID': ev.recurrenceId = parseDT(value, params); break;
      case 'UID': ev.uid = value; break;
      case 'URL': ev.url = value; break;
    }
  }
  return events.filter((e) => e.status !== 'CANCELLED').map((e) => ({ ...e, cal: calName }));
}

function durationMs(e) {
  if (e.end) return e.end.t - e.start.t;
  const m = (e.duration || '').match(/P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/);
  if (m && m[0] !== 'P') return ((+m[1] || 0) * 7 * DAY) + ((+m[2] || 0) * DAY) + ((+m[3] || 0) * 3600e3) + ((+m[4] || 0) * 60e3) + ((+m[5] || 0) * 1e3);
  return e.start.allDay ? DAY : 0;
}

const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/** expand one event into occurrences overlapping [from, to) */
function expand(e, from, to) {
  const dur = durationMs(e);
  const out = [];
  const add = (t) => { if (t + dur > from && t < to && !e.exdates.includes(t)) out.push({ start: t, end: t + dur }); };
  if (!e.rrule) { add(e.start.t); return out; }

  const r = e.rrule;
  const freq = r.FREQ, interval = +r.INTERVAL || 1;
  const until = r.UNTIL ? (parseDT(r.UNTIL, {}) || {}).t : Infinity;
  const count = r.COUNT ? +r.COUNT : Infinity;
  const byday = r.BYDAY ? r.BYDAY.split(',').map((d) => d.slice(-2)) : null;
  const base = new Date(e.start.t);
  let n = 0;

  for (let i = 0; i < 2000 && n < count; i++) {
    let cands = [];
    const d = new Date(base);
    if (freq === 'DAILY') d.setDate(base.getDate() + i * interval), cands = [d];
    else if (freq === 'WEEKLY') {
      const wk = new Date(base); wk.setDate(base.getDate() - base.getDay() + i * 7 * interval);
      const days = byday ? byday.map((x) => WD[x]).sort() : [base.getDay()];
      cands = days.map((wd) => { const c = new Date(wk); c.setDate(wk.getDate() + wd); c.setHours(base.getHours(), base.getMinutes(), base.getSeconds()); return c; });
    } else if (freq === 'MONTHLY') d.setMonth(base.getMonth() + i * interval), cands = [d];
    else if (freq === 'YEARLY') d.setFullYear(base.getFullYear() + i * interval), cands = [d];
    else { add(e.start.t); break; }

    let past = false;
    for (const c of cands) {
      const t = c.getTime();
      if (t < e.start.t) continue;
      if (t > until) { past = true; break; }
      n++;
      if (n > count) break;
      add(t);
      if (t > to) { past = true; break; }
    }
    if (past) break;
  }
  return out;
}

const FEED_TTL = 10 * 60000;
const feeds = new Map();           // url -> { at, evs, inflight }

/** fetch + parse one feed, cached for FEED_TTL so browsing months doesn't refetch */
function feed(c, force) {
  const url = c.url.replace(/^webcal:/i, 'https:');
  const f = feeds.get(url);
  if (f && f.inflight) return f.inflight;
  if (!force && f && f.evs && Date.now() - f.at < FEED_TTL) return Promise.resolve(f.evs);
  const inflight = (async () => {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'life-dashboard' } });
    if (!r.ok) throw new Error(`${r.status}`);
    return parseICS(await r.text(), c.name || 'CAL');
  })().then((evs) => { feeds.set(url, { at: Date.now(), evs }); return evs; },
    (e) => { feeds.set(url, { ...(f || {}), inflight: null }); throw e; });
  feeds.set(url, { ...(f || {}), inflight });
  return inflight;
}

async function load(cals, from, to, force, limit) {
  const errors = [];
  const occ = [];
  await Promise.all(cals.map(async (c) => {
    try {
      const evs = await feed(c, force);
      // moved single occurrences (RECURRENCE-ID) replace the generated one
      const moved = new Set(evs.filter((e) => e.recurrenceId).map((e) => e.uid + '@' + e.recurrenceId.t));
      for (const e of evs) {
        for (const o of expand(e, from, to)) {
          if (!e.recurrenceId && moved.has(e.uid + '@' + o.start)) continue;
          occ.push({ title: e.title || '(busy)', location: e.location || '', allDay: e.start.allDay, start: o.start, end: o.end, cal: e.cal, url: e.url || null });
        }
      }
    } catch (e) { errors.push(`${c.name || 'calendar'}: ${e.message}`); }
  }));
  occ.sort((a, b) => a.start - b.start || b.allDay - a.allDay);
  return { events: occ.slice(0, limit), errors, configured: cals.length, at: Date.now(), from, to };
}

/** default: today + 15 days. range {from, to} (ms, at most ~4 months) for the month view */
async function status(cfg, force, range) {
  const cals = (cfg.calendars || []).filter((c) => c && c.url);
  if (!cals.length) return { events: [], errors: [], configured: 0 };
  if (range && Number.isFinite(range.from) && Number.isFinite(range.to) && range.to > range.from) {
    const to = Math.min(range.to, range.from + 124 * DAY);
    return load(cals, range.from, to, force, 2000);
  }
  const key = cals.map((c) => c.url).join('|');
  if (!force && memo.val && memo.key === key && Date.now() - memo.at < FEED_TTL) return memo.val;
  if (memo.inflight) return memo.inflight;
  const from = new Date(); from.setHours(0, 0, 0, 0);
  memo.inflight = load(cals, from.getTime(), from.getTime() + 15 * DAY, force, 200).then((v) => { memo = { at: Date.now(), key, val: v, inflight: null }; return v; })
    .catch((e) => { memo.inflight = null; return { events: [], errors: [e.message], configured: cals.length }; });
  return memo.inflight;
}

module.exports = { status, parseICS, expand };
