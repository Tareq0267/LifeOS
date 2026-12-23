/* LIFE.OS — AI cockpit: agent sessions + plan limits */
'use strict';

const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const spin = () => SPIN[Math.floor(Date.now() / 90) % SPIN.length];

/* ══ AGENTS ══ */

const AG = { scroll: 0, sel: null, prev: new Map(), notify: false };
try { AG.notify = localStorage.getItem('lifeos.notify') === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted'; } catch {}

const AGENT_STATE = {
  working: { label: 'WORKING', cls: 'a' },
  done:    { label: 'YOUR TURN', cls: 'w' },
  idle:    { label: 'IDLE', cls: 'd' },
  ended:   { label: 'ENDED', cls: 'dd' },
};
const agentState = (a) => AGENT_STATE[a.state] || { label: String(a.state || '?').toUpperCase().slice(0, 9), cls: 'e' };
const needsYou = (a) => a.alive && !['working', 'idle', 'done', 'ended'].includes(a.state);

/** compare with the last poll: announce finished / blocked agents */
function agentEvents(list) {
  for (const a of list) {
    const before = AG.prev.get(a.id);
    if (before && before !== a.state) {
      let msg = null;
      if (before === 'working' && (a.state === 'done' || a.state === 'idle')) msg = `✓ ${a.name} finished — ${a.project}`;
      else if (needsYou(a)) msg = `● ${a.name} needs you (${a.state}) — ${a.project}`;
      if (msg) {
        say(msg);
        if (AG.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try { new Notification('LIFE.OS · Claude', { body: msg, tag: a.id }); } catch {}
        }
      }
    }
    AG.prev.set(a.id, a.state);
  }
}

async function toggleNotify() {
  if (AG.notify) { AG.notify = false; }
  else if (typeof Notification === 'undefined') { say('notifications not supported here'); return; }
  else {
    const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    AG.notify = p === 'granted';
    if (!AG.notify) say('notifications blocked — allow them for this window in browser settings');
  }
  try { localStorage.setItem('lifeos.notify', AG.notify ? '1' : '0'); } catch {}
  dirty = true;
}

function openIn(path, app) {
  post('/api/open', { path, with: app }).then((r) => say(r.ok ? `opening ${path.split(/[\\/]/).pop()} in ${app || 'vs code'}` : 'open failed: ' + r.error));
}

function drawAgents(s, r, foc) {
  const d = D.AGENTS;
  const list = d ? d.agents : [];
  const live = list.filter((a) => a.state !== 'ended');
  const working = list.filter((a) => a.state === 'working').length;
  const turn = list.filter((a) => a.state === 'done' || needsYou(a)).length;
  s.box(r, working ? `AGENTS ${spin()} ${working}` : 'AGENTS', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, 'looking for claude sessions…', 'd', W); return; }

  // summary + notify toggle
  let sx = x;
  const chip = (txt, cls) => { if (sx + txt.length <= x + W - 14) { s.text(sx, y, txt, cls); sx += txt.length + 2; } };
  chip(`${working} working`, working ? 'a' : 'dd');
  chip(`${turn} your turn`, turn ? 'w' : 'dd');
  chip(`${live.length - working - turn} idle`, 'd');
  button(s, x + W - 12, y, AG.notify ? '[notify on] ' : '[notify off]', toggleNotify, AG.notify ? 'a' : 'd');
  y += 2;

  if (!list.length) {
    s.text(x, y, 'no claude code sessions right now', 'd', W);
    s.text(x, y + 2, 'start `claude` in any project and it shows up here —', 'dd', W);
    s.text(x, y + 3, 'working, waiting on you, or done.', 'dd', W);
    return;
  }

  // cards: live sessions get 3 rows, ended ones 1 row
  const rows = [];
  for (const a of list) rows.push(a.state === 'ended' ? { a, h: 1 } : { a, h: 3 });
  const avail = r.y + r.h - 1 - y;
  let totalH = rows.reduce((n, c) => n + c.h + (c.h > 1 ? 1 : 0), 0);
  AG.scroll = clamp(AG.scroll, 0, Math.max(0, rows.length - 1));
  let cy = y;
  let shownEndedHeader = false;
  for (let i = AG.scroll; i < rows.length; i++) {
    const { a, h } = rows[i];
    if (a.state === 'ended' && !shownEndedHeader) {
      if (cy >= r.y + r.h - 2) break;
      s.text(x, cy, 'RECENT', 'dd', W);
      cy++; shownEndedHeader = true;
    }
    if (cy + h > r.y + r.h - 1) break;
    const stt = agentState(a);
    const sel = AG.sel === a.id;

    if (h === 1) {
      s.trunc(x, cy, `· ${a.name}`, 'd', Math.floor(W * 0.55));
      s.trunc(x + Math.floor(W * 0.57), cy, a.project, 'dd', Math.floor(W * 0.28));
      s.text(x + W - 4, cy, ago(a.lastAt).padStart(4), 'dd', 4);
      s.hit(x, cy, W, 1, () => { AG.sel = sel ? null : a.id; });
      if (sel && a.cwd) buttonsRight(s, x + W - 5, cy, [['[code]', () => openIn(a.cwd)], ['[resume]', () => copyText(`cd "${a.cwd}" && claude --resume ${a.id}`)]]);
      cy += 1;
      continue;
    }

    // row 1: state badge, name, age
    const badge = a.state === 'working' ? `${spin()} ${stt.label}` : `● ${stt.label}`;
    s.text(x, cy, badge, stt.cls, 12);
    const since = a.state === 'working' ? dur(Date.now() - (a.since || Date.now())) : ago(a.lastAt || a.since);
    s.text(x + W - since.length, cy, since, 'd', since.length);
    s.trunc(x + 13, cy, a.name, sel ? 'rev' : 'b', W - 13 - since.length - 1);
    // row 2: last prompt
    s.trunc(x + 2, cy + 1, a.prompt ? '❯ ' + a.prompt : '❯ —', 'd', W - 2);
    // row 3: project · branch · model · context bar  (or actions when selected)
    const ry = cy + 2;
    if (sel) {
      let bx = x + 2;
      bx += button(s, bx, ry, '[open in code]', () => openIn(a.cwd), 'a', x + W) + 1;
      bx += button(s, bx, ry, '[folder]', () => openIn(a.cwd, 'explorer'), 'a', x + W) + 1;
      bx += button(s, bx, ry, '[copy resume cmd]', () => copyText(`cd "${a.cwd}" && claude --resume ${a.id}`), 'a', x + W) + 1;
    } else {
      const meta = [a.project, a.branch && a.branch !== 'HEAD' ? '⎇ ' + a.branch : null, a.model ? a.model.replace(/^claude-/, '') : null].filter(Boolean).join(' · ');
      const ctxW = Math.min(16, Math.floor(W * 0.3));
      s.trunc(x + 2, ry, meta, 'dd', W - ctxW - 10);
      if (a.ctxPct != null) {
        const pct = clamp(a.ctxPct, 0, 100);
        s.text(x + W - ctxW - 8, ry, 'ctx', 'dd', 3);
        bar(s, x + W - ctxW - 4, ry, ctxW, pct / 100, levelCls(pct));
        s.text(x + W - 3, ry, String(pct).padStart(3), 'd', 3);
      }
    }
    s.hit(x, cy, W, 2, () => { AG.sel = sel ? null : a.id; });
    cy += 4;
  }
  if (totalH > avail) s.put(r.x + r.w - 1, y + Math.round(AG.scroll / Math.max(1, rows.length - 1) * (avail - 1)), '█', 'a');
}

panel('AGENTS', {
  title: 'AGENTS', blurb: 'every claude code session — working, your turn, done', w: 1.3,
  src: '/api/agents', every: 4000, always: true,
  draw: drawAgents,
  load: () => api('/api/agents').then((j) => { D.AGENTS = j; agentEvents(j.agents); }),
  wheel(steps) { AG.scroll = Math.max(0, AG.scroll + steps); },
  key(k) {
    if (k === 'j' || k === 'ArrowDown') { AG.scroll++; return true; }
    if (k === 'k' || k === 'ArrowUp') { AG.scroll = Math.max(0, AG.scroll - 1); return true; }
  },
});

/* ══ LIMITS ══ */

function installHook() {
  say('connecting status line…');
  post('/api/limits/install').then((r) => {
    if (r.ok) say(r.already ? 'already connected' : 'connected ✓ real limits appear after your next claude message');
    else say('could not connect: ' + r.error);
    loadPanel('LIMITS', true);
  });
}

function limitBar(s, x, y, W, label, pct, sub) {
  pct = clamp(Math.round(pct), 0, 999);
  s.text(x, y, label, 'b', W);
  const val = pct + '%';
  s.text(x + W - val.length, y, val, levelCls(pct), val.length);
  bar(s, x, y + 1, W, pct / 100, levelCls(pct));
  if (sub) s.trunc(x, y + 2, sub, 'd', W);
}

function drawLimits(s, r, foc) {
  s.box(r, 'LIMITS', foc);
  const d = D.LIMITS;
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, 'reading usage…', 'd', W); return; }
  const now = Date.now();
  const bottom = r.y + r.h - 1;

  const real = d.real;
  const fresh = real && real.five_hour && real.five_hour.resets_at * 1000 > now;
  if (real && (real.five_hour || real.seven_day)) {
    if (real.five_hour) {
      const reset = real.five_hour.resets_at * 1000;
      limitBar(s, x, y, W, '5-HOUR WINDOW', real.five_hour.used_percentage,
        reset > now ? `resets in ${dur(reset - now)}  ·  ${hhmm(reset)}` : 'window has reset');
      y += 4;
    }
    if (real.seven_day && y + 3 < bottom) {
      const reset = real.seven_day.resets_at * 1000;
      const day = new Date(reset).toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase();
      limitBar(s, x, y, W, 'WEEKLY', real.seven_day.used_percentage, `resets ${day} ${hhmm(reset)}  ·  in ${dur(reset - now)}`);
      y += 4;
    }
    if (real.spend_limit && y + 3 < bottom) {
      limitBar(s, x, y, W, 'SPEND LIMIT', real.spend_limit.used_percentage, '');
      y += 4;
    }
    if (y < bottom) s.trunc(x, y, `live from claude code · updated ${ago(real.updatedAt)} ago${fresh ? '' : ' (stale)'}`, 'dd', W), y += 2;
  } else {
    // no status line data yet: estimate from transcripts
    const b = d.block;
    if (b) {
      // no real limit known: show how far through the window you are, and how hard you're going
      const elapsed = (now - b.start) / (b.end - b.start) * 100;
      s.text(x, y, '5-HOUR BLOCK', 'b');
      s.text(x + 13, y, 'estimate', 'dd');
      const left = `ends in ${dur(b.end - now)}`;
      s.text(x + W - left.length, y, left, 'a');
      bar(s, x, y + 1, W, elapsed / 100, 'h3');
      s.trunc(x, y + 2, `${fmt(b.tok)} tokens · ${b.msgs} msgs · started ${hhmm(b.start)}`, 'd', W);
      y += 4;
      if (y + 1 < bottom && d.biggestBlock) {
        const vs = Math.round(b.tok / d.biggestBlock * 100);
        s.text(x, y, 'VS YOUR BIGGEST BLOCK', 'd');
        const tag = vs > 100 ? `${vs}% · new high` : `${vs}%`;
        s.text(x + W - tag.length, y, tag, vs > 100 ? 'w' : 'b');
        bar(s, x, y + 1, W, Math.min(1, vs / 100), vs > 100 ? 'w' : 'h2');
        y += 3;
      }
      if (y < bottom) {
        s.trunc(x, y, `burn ${fmt(b.burn)}/min  ·  on pace for ${fmt(b.projected)} by ${hhmm(b.end)}`, 'd', W);
        y += 2;
      }
    } else {
      s.text(x, y, 'no active 5-hour block', 'd', W);
      s.text(x, y + 1, 'it starts with your next claude message', 'dd', W);
      y += 3;
    }
    if (y + 2 < bottom) {
      if (d.otherStatusLine) {
        s.trunc(x, y, 'real % needs data/limits.json — see README (you have a custom status line)', 'w', W);
        y += 2;
      } else if (!d.hook) {
        s.trunc(x, y, 'estimates only. get the exact % from claude code:', 'dd', W);
        button(s, x, y + 1, '[connect real limits]', installHook, 'a', x + W);
        y += 3;
      } else {
        s.trunc(x, y, 'status line connected — exact % after your next message', 'dd', W);
        y += 2;
      }
    }
  }

  // this week, one bar per day
  const chartH = Math.min(5, bottom - y - 2);
  if (chartH >= 2 && d.week) {
    s.text(x, y, 'THIS WEEK', 'd', W);
    s.text(x + W - fmt(d.weekTotal).length, y, fmt(d.weekTotal), 'b');
    y++;
    const colW = Math.max(1, Math.floor(W / 7));
    const max = Math.max(...d.week.map((w) => w.tok), 1);
    d.week.forEach((w, i) => {
      const units = w.tok / max * chartH * 8;
      const cx = x + i * colW;
      for (let row = 0; row < chartH; row++) {
        const u = clamp(units - (chartH - 1 - row) * 8, 0, 8);
        if (u > 0) s.fill(cx, y + row, Math.max(1, colW - 1), 1, SPARK[Math.round(u)], i === 6 ? 'a' : 'h3');
      }
      const lbl = new Date(w.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'narrow' });
      s.text(cx, y + chartH, lbl, i === 6 ? 'a' : 'dd', 1);
      s.hit(cx, y, colW, chartH + 1, () => say(`${w.date}: ${fmt(w.tok)} tokens`));
    });
  }
}

panel('LIMITS', {
  title: 'LIMITS', blurb: '5-hour + weekly plan limits, burn rate, reset times',
  src: '/api/limits', every: 15000, draw: drawLimits,
});
