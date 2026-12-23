/* LIFE.OS — life panels: time & weather, calendar */
'use strict';

/* ══ TIME & WEATHER ══ */

const CLK = { confirm: null, at: 0 };

function askCity() {
  askField({
    label: 'WEATHER CITY', value: (D.CLOCK && D.CLOCK.place) || '',
    help: ['any city name, e.g. London, São Paulo, Tokyo'],
    submit: (v) => post('/api/config', { op: 'set', key: 'weather_city', value: v }).then((r) => { say(r.ok ? 'city set ✓' : r.error); loadPanel('CLOCK', true); }),
  });
}
function addClock() {
  askField({
    label: 'ADD A CLOCK', help: ['an IANA timezone, e.g. Asia/Tokyo, Europe/Berlin, America/New_York'],
    submit: (v) => post('/api/config', { op: 'add', list: 'clocks', item: { tz: v.trim() } }).then((r) => { say(r.ok ? 'clock added ✓' : r.error); loadPanel('CLOCK', true); }),
  });
}

function drawClock(s, r, foc) {
  s.box(r, 'TIME & WEATHER', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  const bottom = r.y + r.h - 1;
  const now = new Date();
  const d = D.CLOCK;

  // big clock
  button(s, r.x + r.w - 13, r.y, '[style]', openStyles, 'd');
  const hm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const bw = bigWidth(hm);
  if (W >= bw + 4 && r.h >= bigRows() + 6) {
    const cx = x + Math.max(0, Math.floor((W - bw - 3) / 2));
    bigText(s, cx, y, hm, 'a');
    s.text(cx + bw + 1, y + bigRows() - 1, pad2(now.getSeconds()), 'd', 2);
    y += bigRows();
    const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
    s.text(x + Math.max(0, Math.floor((W - date.length) / 2)), y, date, 'b', W);
    y += 2;
  } else {
    s.text(x, y, `${hm}:${pad2(now.getSeconds())}  ${now.toDateString()}`, 'b', W);
    y += 2;
  }

  if (!d) { if (y < bottom) s.text(x, y, 'fetching weather…', 'd', W); return; }

  // world clocks, one line
  if (d.clocks && d.clocks.length && y < bottom) {
    let cx = x;
    d.clocks.forEach((c, i) => {
      const t = hhmm(now, c.tz);
      const label = `${c.name} ${t}`;
      if (cx + label.length > x + W - 4) return;
      s.text(cx, y, c.name, 'd'); s.text(cx + c.name.length + 1, y, t, '');
      const sure = CLK.confirm === i && Date.now() - CLK.at < 4000;
      if (sure) s.text(cx, y, label, 'e');
      s.hit(cx, y, label.length, 1, () => {
        if (sure) { CLK.confirm = null; post('/api/config', { op: 'remove', list: 'clocks', index: i }).then(() => loadPanel('CLOCK', true)); return; }
        CLK.confirm = i; CLK.at = Date.now();
        say(`${c.name} · ${c.tz} · ${new Date().toLocaleDateString(undefined, { timeZone: c.tz, weekday: 'long' })} — click again to remove`);
      });
      cx += label.length + 3;
    });
    button(s, x + W - 3, y, '[+]', addClock, 'dd');
    y += 2;
  }

  if (d.error) { s.trunc(x, y, 'weather: ' + d.error, 'e', W - 8); button(s, x + W - 6, y, '[city]', askCity, 'a'); return; }
  if (y + 4 >= bottom) return;

  // picture + current conditions
  const art = wxArt(d.now.code, d.now.day);
  const artW = 12;
  const showArt = W >= 34 && y + 5 <= bottom;
  const tx = showArt ? x + artW + 2 : x;
  if (showArt) art.forEach((ln, i) => s.text(x, y + i, ln, d.now.code === 0 && d.now.day ? 'w' : d.now.code >= 95 ? 'e' : 'a2', artW));
  const temp = `${Math.round(d.now.temp)}°`;
  if (W - (tx - x) >= bigWidth(temp) + 14 && y + Math.max(5, bigRows()) <= bottom) {
    // big temperature, with the details stacked beside it
    bigText(s, tx, y, temp, 'b');
    const dx = tx + bigWidth(temp) + 2, dW = x + W - dx;
    const today = d.daily[0];
    s.trunc(dx, y, wmo(d.now.code), 'a', dW);
    s.trunc(dx, y + 1, `feels ${Math.round(d.now.feels)}°`, 'd', dW);
    s.trunc(dx, y + 2, d.place.toLowerCase(), 'd', dW);
    s.trunc(dx, y + 3, `${d.now.humidity}% humid · wind ${Math.round(d.now.wind)}km/h`, 'dd', dW);
    if (today) s.trunc(dx, y + 4, `↑${Math.round(today.max)}° ↓${Math.round(today.min)}° · rain ${today.rain}%`, 'dd', dW);
  } else {
    s.trunc(tx, y, `${temp} ${wmo(d.now.code)}`, 'b', x + W - tx);
    s.trunc(tx, y + 1, d.place.toLowerCase(), 'd', x + W - tx);
  }
  s.hit(x, y, W, 5, askCity, { quiet: true, cursor: 'pointer' });
  y += 6;

  // next 24h: temperature curve + rain chance
  if (y + 3 < bottom && d.hourly.length) {
    s.text(x, y, 'NEXT 24H', 'd');
    const lo = Math.round(Math.min(...d.hourly.map((h) => h.temp))), hi = Math.round(Math.max(...d.hourly.map((h) => h.temp)));
    s.text(x + W - `${lo}°–${hi}°`.length, y, `${lo}°–${hi}°`, 'dd');
    y++;
    const temps = d.hourly.map((h) => h.temp - lo + 1);
    sparkArea(s, x, y, W, 2, temps, 'h3');
    const step = d.hourly.length / W;
    for (let i = 0; i < W; i++) {
      const h = d.hourly[Math.floor(i * step)];
      if (h && h.rain >= 40) s.put(x + i, y + 2, h.rain >= 70 ? '▓' : '░', 'a2');
    }
    s.hit(x, y, W, 3, (cx) => { const h = d.hourly[Math.floor((cx - x) * step)]; if (h) say(`${pad2(h.hour)}:00 · ${Math.round(h.temp)}° · ${wmo(h.code)} · rain ${h.rain}%`); }, { cell: true });
    y += 3;
    for (let i = 0; i < W; i += Math.max(6, Math.floor(W / 4))) {
      const h = d.hourly[Math.floor(i * step)];
      if (h) s.text(x + i, y, pad2(h.hour), 'dd', 2);
    }
    y += 2;
  }

  // 5 day forecast
  for (const day of d.daily.slice(1)) {
    if (y >= bottom) break;
    const name = new Date(day.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase();
    s.text(x, y, name, 'd', 4);
    s.trunc(x + 5, y, wmo(day.code), '', Math.max(0, W - 24));
    s.text(x + W - 18, y, `${Math.round(day.max)}°/${Math.round(day.min)}°`.padStart(8), 'b', 8);
    s.text(x + W - 8, y, `☂${day.rain}%`.padStart(8), day.rain >= 60 ? 'a2' : 'dd', 8);
    y++;
  }
}

panel('CLOCK', {
  title: 'TIME & WEATHER', blurb: 'big clock, world clocks, weather + 5-day forecast',
  src: '/api/weather', every: 600000, draw: drawClock,
});

/* ══ CALENDAR ══ */

const CAL = { scroll: 0 };

function addCalendar() {
  askField({
    label: 'CALENDAR iCAL LINK',
    help: [
      'google calendar: settings ⚙ → click your calendar → "integrate calendar"',
      '→ copy "secret address in iCal format" and paste it here.',
      'outlook: settings → shared calendars → publish → ICS link.',
    ],
    submit: (v) => post('/api/config', { op: 'add', list: 'calendars', item: { url: v, name: 'CAL' } })
      .then((r) => { say(r.ok ? 'calendar added ✓ — loading events' : r.error); loadPanel('CALENDAR', true); }),
  });
}

function drawCalendar(s, r, foc) {
  s.box(r, 'CALENDAR', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  const bottom = r.y + r.h - 1;
  const d = D.CALENDAR;
  if (!d) { s.text(x, y + 1, 'loading…', 'd', W); return; }

  if (!d.configured) {
    s.text(x, y + 1, 'no calendar connected', 'b', W);
    wrap('paste the private iCal link from google calendar, outlook or apple — no login needed, it stays on this machine.', W)
      .forEach((l, i) => s.text(x, y + 3 + i, l, 'd', W));
    button(s, x, y + 7, '[+ connect a calendar]', addCalendar, 'a');
    return;
  }

  const now = Date.now();
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const events = d.events.filter((e) => e.end > now || (e.allDay && e.start >= day0.getTime()));
  const timed = events.filter((e) => !e.allDay);
  const current = timed.find((e) => e.start <= now && e.end > now);
  const next = timed.find((e) => e.start > now);

  // headline: what's now / next
  if (current) {
    s.text(x, y, '▶ NOW', 'a');
    s.trunc(x + 7, y, current.title, 'b', W - 7);
    s.trunc(x + 7, y + 1, `until ${hhmm(current.end)} · ${dur(current.end - now)} left${current.location ? ' · ' + current.location : ''}`, 'd', W - 7);
    y += 3;
  }
  if (next && y + 2 < bottom) {
    const inMs = next.start - now;
    s.text(x, y, 'NEXT', 'a2');
    s.trunc(x + 7, y, next.title, 'b', W - 7 - 10);
    const cd = inMs < 864e5 ? `in ${dur(inMs)}` : new Date(next.start).toLocaleDateString(undefined, { weekday: 'short' });
    s.text(x + W - cd.length, y, cd, inMs < 15 * 60000 ? 'w' : 'a', cd.length);
    s.trunc(x + 7, y + 1, `${hhmm(next.start)}–${hhmm(next.end)}${next.location ? ' · ' + next.location : ''}`, 'd', W - 7);
    s.hit(x, y, W, 2, () => (next.url ? openUrl(next.url) : say(`${next.title} · ${new Date(next.start).toLocaleString()}`)));
    y += 3;
  } else if (!current && y < bottom) {
    s.text(x, y, 'nothing else scheduled soon', 'd', W);
    y += 2;
  }

  // agenda
  const rows = [];
  let lastDay = null;
  for (const e of events) {
    const dk = new Date(e.start); dk.setHours(0, 0, 0, 0);
    const key = dk.getTime();
    if (key !== lastDay) {
      const diff = Math.round((key - day0.getTime()) / 864e5);
      const label = diff <= 0 ? 'TODAY' : diff === 1 ? 'TOMORROW' : dk.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase();
      rows.push({ head: label });
      lastDay = key;
    }
    rows.push({ e });
  }
  const { start } = scrollList(s, r, y, bottom - y - (d.errors.length ? 1 : 0), rows.length, 1, CAL, 'scroll');
  for (let i = start, row = y; i < rows.length && row < bottom - (d.errors.length ? 1 : 0); i++, row++) {
    const it = rows[i];
    if (it.head) { s.text(x, row, it.head, 'a2', W); continue; }
    const e = it.e;
    const live = e.start <= now && e.end > now;
    s.text(x, row, e.allDay ? 'all day' : hhmm(e.start), live ? 'a' : 'd', 7);
    s.trunc(x + 8, row, e.title, live ? 'b' : '', W - 8 - (d.configured > 1 ? 6 : 0));
    if (d.configured > 1) s.text(x + W - 5, row, e.cal.slice(0, 5), 'dd', 5);
    s.hit(x, row, W, 1, () => (e.url ? openUrl(e.url) : say(`${e.title} · ${e.allDay ? 'all day' : hhmm(e.start) + '–' + hhmm(e.end)}${e.location ? ' · ' + e.location : ''}`)));
  }
  if (d.errors.length) s.trunc(x, bottom - 1, '⚠ ' + d.errors[0], 'e', W - 4);
  button(s, r.x + r.w - 12, r.y, '[+cal]', addCalendar, 'd');
}

/* ══ CALENDAR · month view (zoomed) ══ */

const DAYMS = 864e5;
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const MON = { month: null, sel: null, data: null, key: '', loading: false, at: 0, scroll: 0 };

function monthGoto(delta) {
  const m = new Date(MON.month); m.setMonth(m.getMonth() + delta);
  MON.month = m.getTime(); MON.scroll = 0;
  // keep the selected day-of-month where possible
  const sel = new Date(MON.sel || Date.now());
  const last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  MON.sel = new Date(m.getFullYear(), m.getMonth(), Math.min(sel.getDate(), last)).getTime();
  dirty = true;
}
function monthToday() {
  const t = new Date(); MON.month = new Date(t.getFullYear(), t.getMonth(), 1).getTime(); MON.sel = dayStart(t); MON.scroll = 0; dirty = true;
}
function monthSelect(t) { MON.sel = t; MON.scroll = 0; dirty = true; }

/** the 6-week-or-fewer grid for the shown month, monday first */
function monthGrid() {
  const m = new Date(MON.month);
  const first = m.getTime();
  const offset = (m.getDay() + 6) % 7;
  const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((offset + days) / 7);
  const start = addDays(first, -offset);
  return { start, end: addDays(start, weeks * 7), weeks, month: m.getMonth(), year: m.getFullYear() };
}

function loadMonth(g, force) {
  const key = `${g.start}-${g.end}`;
  if (MON.loading) return;
  if (!force && MON.key === key && Date.now() - MON.at < 300000) return;
  MON.loading = true;
  api(`/api/calendar?from=${g.start}&to=${g.end}${force ? '&force=1' : ''}`)
    .then((j) => { MON.data = j; MON.key = key; MON.at = Date.now(); })
    .catch(() => {})
    .finally(() => { MON.loading = false; dirty = true; });
}

/** events bucketed by local day; multi-day events land on every day they cover */
function byDay(events, from, to) {
  const out = new Map();
  for (const e of events) {
    const last = e.end > e.start ? e.end - 1 : e.start;
    for (let t = dayStart(Math.max(e.start, from)); t <= last && t < to; t = addDays(t, 1)) {
      if (!out.has(t)) out.set(t, []);
      out.get(t).push(e);
    }
  }
  for (const list of out.values()) list.sort((a, b) => b.allDay - a.allDay || a.start - b.start);
  return out;
}

/** box-drawing lattice through the given column / row edges */
function lattice(s, xs, ys, cls) {
  const x0 = xs[0], x1 = xs[xs.length - 1], y0 = ys[0], y1 = ys[ys.length - 1];
  for (const y of ys) for (let x = x0; x <= x1; x++) s.put(x, y, '─', cls);
  for (const x of xs) for (let y = y0; y <= y1; y++) s.put(x, y, '│', cls);
  ys.forEach((y, j) => xs.forEach((x, i) => {
    const top = j === 0, bot = j === ys.length - 1, lft = i === 0, rgt = i === xs.length - 1;
    const ch = top ? (lft ? '┌' : rgt ? '┐' : '┬') : bot ? (lft ? '└' : rgt ? '┘' : '┴') : (lft ? '├' : rgt ? '┤' : '┼');
    s.put(x, y, ch, cls);
  }));
}

/** redraw one cell's outline in a heavier style (the selected day) */
function outline(s, x0, y0, x1, y1, cls) {
  for (let x = x0 + 1; x < x1; x++) { s.put(x, y0, '═', cls); s.put(x, y1, '═', cls); }
  for (let y = y0 + 1; y < y1; y++) { s.put(x0, y, '║', cls); s.put(x1, y, '║', cls); }
  s.put(x0, y0, '╔', cls); s.put(x1, y0, '╗', cls); s.put(x0, y1, '╚', cls); s.put(x1, y1, '╝', cls);
}

const evInfo = (e) => `${e.title} · ${e.allDay ? 'all day' : hhmm(e.start) + '–' + hhmm(e.end)}${e.location ? ' · ' + e.location : ''}`;

function drawMonth(s, r, foc) {
  s.box(r, 'CALENDAR', foc);
  const d = D.CALENDAR;
  if (!d || !d.configured) return drawCalendar(s, r, foc);
  if (MON.month == null) monthToday();
  const g = monthGrid();
  loadMonth(g);

  const now = Date.now(), today = dayStart(now);
  const x = r.x + 2, W = r.w - 4, top = r.y + 1, bottom = r.y + r.h - 1;
  const sideW = clamp(Math.floor(W * 0.27), 30, 46);
  const gW = W - sideW - 2;

  // ── header: ◀ MONTH YEAR ▶  [today]
  const title = new Date(MON.month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }).toUpperCase();
  let hx = x;
  hx += button(s, hx, top, '[◀]', () => monthGoto(-1), 'a') + 2;
  s.text(hx, top, title, 'b'); hx += title.length + 2;
  hx += button(s, hx, top, '[▶]', () => monthGoto(1), 'a') + 3;
  const inThisMonth = today >= g.start && new Date(today).getMonth() === g.month && new Date(today).getFullYear() === g.year;
  button(s, hx, top, '[today]', monthToday, inThisMonth ? 'dd' : 'a2');
  const md = MON.data && MON.key === `${g.start}-${g.end}` ? MON.data : null;
  const status = MON.loading && !md ? 'loading…' : md ? `${md.events.filter((e) => e.start < g.end && new Date(e.start).getMonth() === g.month).length} events this month` : '';
  s.text(x + gW - status.length, top, status, 'dd', status.length);

  // ── grid geometry
  const colW = Math.floor((gW - 1) / 7);
  const gx = x + Math.floor((gW - 1 - colW * 7) / 2);
  const xs = Array.from({ length: 8 }, (_, i) => gx + i * colW);
  const gy = top + 2;                                  // weekday names row
  const avail = bottom - (gy + 1) - 1;                 // rows left for weeks (incl. borders)
  const rowH = Math.max(3, Math.floor((avail - 1) / g.weeks));
  const ys = Array.from({ length: g.weeks + 1 }, (_, j) => gy + 1 + j * rowH);

  // weekday names
  const names = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const long = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
  names.forEach((n, i) => {
    const lbl = colW - 1 >= 11 ? long[i] : n;
    s.text(xs[i] + 2, gy, lbl, i >= 5 ? 'a2' : 'd', colW - 2);
  });
  lattice(s, xs, ys, 'dd');

  const buckets = byDay(md ? md.events : [], g.start, g.end);
  const inner = colW - 1;
  let selBox = null;
  for (let wk = 0; wk < g.weeks; wk++) {
    for (let wd = 0; wd < 7; wd++) {
      const t = addDays(g.start, wk * 7 + wd);
      const dt = new Date(t);
      const cx = xs[wd] + 1, cy = ys[wk] + 1, cw = inner, ch = rowH - 1;
      const other = dt.getMonth() !== g.month;
      const isToday = t === today, isSel = t === MON.sel;
      const list = buckets.get(t) || [];

      // day number, top-left; today reversed
      const num = String(dt.getDate());
      if (isToday) s.text(cx, cy, ` ${num} `, 'rev', cw);
      else s.text(cx + 1, cy, num, other ? 'dd' : wd >= 5 ? 'a2' : 'b', cw);
      if (isToday && cw >= 12) s.text(cx + num.length + 3, cy, 'TODAY', 'a', cw - num.length - 3);

      // events, one per line; the last line says "+N more" if they don't fit
      const lines = ch - 1;
      const showN = list.length > lines ? Math.max(0, lines - 1) : list.length;
      for (let i = 0; i < showN; i++) {
        const e = list[i], ly = cy + 1 + i;
        const past = e.end <= now, live = e.start <= now && e.end > now;
        const cls = other ? 'dd' : past ? 'd' : live ? 'a' : '';
        if (e.allDay || dayStart(e.start) !== t) {
          s.put(cx, ly, '▌', other ? 'dd' : 'a2');
          s.trunc(cx + 1, ly, e.title, other ? 'dd' : past ? 'd' : 'a2', cw - 1);
        } else if (cw >= 14) {
          s.text(cx + 1, ly, hhmm(e.start), live ? 'a' : 'dd', 5);
          s.trunc(cx + 7, ly, e.title, cls, cw - 7);
        } else {
          s.put(cx, ly, '·', live ? 'a' : 'dd');
          s.trunc(cx + 1, ly, e.title, cls, cw - 1);
        }
      }
      if (list.length > showN && lines > 0) s.text(cx + 1, cy + lines, `+${list.length - showN} more`, 'd', cw - 1);

      s.hit(cx, cy, cw, ch, () => monthSelect(t));
      if (isSel) selBox = [xs[wd], ys[wk], xs[wd + 1], ys[wk + 1]];
    }
  }
  if (selBox) outline(s, ...selBox, 'a');

  // ── side: the selected day in detail
  const sx = x + gW + 2, sW = sideW;
  for (let y = top; y < bottom; y++) s.put(sx - 2, y, '│', 'dd');
  let y = top;
  const sel = new Date(MON.sel);
  const diff = Math.round((MON.sel - today) / DAYMS);
  const rel = diff === 0 ? 'TODAY' : diff === 1 ? 'TOMORROW' : diff === -1 ? 'YESTERDAY' : diff > 0 ? `IN ${diff} DAYS` : `${-diff} DAYS AGO`;
  const dayNum = String(sel.getDate());
  if (sW >= bigWidth(dayNum) + 12 && bottom - top > 20) {
    bigText(s, sx, y, dayNum, 'a');
    const dx = sx + bigWidth(dayNum) + 2;
    s.trunc(dx, y, sel.toLocaleDateString(undefined, { weekday: 'long' }).toUpperCase(), 'b', sx + sW - dx);
    s.trunc(dx, y + 1, sel.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), 'd', sx + sW - dx);
    s.trunc(dx, y + 2, rel, diff === 0 ? 'a' : 'a2', sx + sW - dx);
    y += Math.max(bigRows(), 3) + 1;
  } else {
    s.trunc(sx, y, sel.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase(), 'b', sW);
    s.trunc(sx, y + 1, rel, diff === 0 ? 'a' : 'a2', sW);
    y += 3;
  }
  for (let i = 0; i < sW; i++) s.put(sx + i, y, '─', 'dd');
  y += 1;

  const dayList = buckets.get(MON.sel) || [];
  const listBottom = bottom - 2;
  if (!md && MON.loading) s.text(sx, y + 1, 'loading…', 'd', sW);
  else if (!dayList.length) s.text(sx, y + 1, 'nothing scheduled', 'd', sW);
  else {
    // each event: time line, wrapped title, location
    const blocks = dayList.map((e) => {
      const live = e.start <= now && e.end > now, past = e.end <= now;
      const when = e.allDay ? 'ALL DAY' : dayStart(e.start) !== MON.sel ? `…–${hhmm(e.end)}` : `${hhmm(e.start)}–${hhmm(e.end)}`;
      const ln = [{ t: when + (live ? '  ▶ now' : ''), c: live ? 'a' : past ? 'dd' : 'a2' }];
      wrap(e.title, sW - 2).slice(0, 3).forEach((l) => ln.push({ t: l, c: past ? 'd' : 'b', ind: 2 }));
      if (e.location) ln.push({ t: '@ ' + e.location, c: 'd', ind: 2, tr: true });
      if (d.configured > 1) ln.push({ t: e.cal, c: 'dd', ind: 2 });
      return { e, ln };
    });
    const flat = [];
    blocks.forEach((b, i) => { b.ln.forEach((l) => flat.push({ ...l, e: b.e })); if (i < blocks.length - 1) flat.push({ gap: true }); });
    const avail2 = listBottom - y;
    const { start } = scrollList(s, { x: sx, y, w: sW + 1, h: avail2 }, y + 1, avail2 - 1, flat.length, 1, MON, 'scroll');
    for (let i = start, row = y + 1; i < flat.length && row < listBottom; i++, row++) {
      const l = flat[i];
      if (l.gap) continue;
      s.trunc(sx + (l.ind || 0), row, l.t, l.c, sW - (l.ind || 0));
      s.hit(sx, row, sW, 1, () => (l.e.url ? openUrl(l.e.url) : say(evInfo(l.e))));
    }
  }

  const err = (md && md.errors && md.errors[0]) || (d.errors && d.errors[0]);
  if (err) s.trunc(sx, bottom - 1, '⚠ ' + err, 'e', sW);
  else s.trunc(sx, bottom - 1, '< > month · home: today · click a day', 'dd', sW);
  button(s, r.x + r.w - 12, r.y, '[+cal]', addCalendar, 'd');
}

function drawCalendarPanel(s, r, foc) {
  if (zoom === 'CALENDAR' && r.w >= 90 && r.h >= 24) return drawMonth(s, r, foc);
  drawCalendar(s, r, foc);
  if (r.h > 12 && r.w > 40) {
    const hint = 'zoom [+] for month view';
    s.text(r.x + r.w - hint.length - 2, r.y + r.h - 1, hint, 'dd', hint.length);
  }
}

panel('CALENDAR', {
  title: 'CALENDAR', blurb: "now / next + agenda from any iCal link (google, outlook); zoom it for a month view",
  src: '/api/calendar', every: 300000, draw: drawCalendarPanel,
  wheel(steps) {
    if (zoom === 'CALENDAR') MON.scroll = Math.max(0, MON.scroll + steps);
    else CAL.scroll = Math.max(0, CAL.scroll + steps);
  },
  key(k) {
    if (zoom !== 'CALENDAR' || MON.month == null) return false;
    if (k === '<' || k === 'PageUp') { monthGoto(-1); return true; }
    if (k === '>' || k === 'PageDown') { monthGoto(1); return true; }
    if (k === 'Home') { monthToday(); return true; }
    return false;
  },
});
