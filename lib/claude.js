'use strict';
/* Claude Code: plan limits, live agent sessions, active time.
   Transcripts are read incrementally — only bytes appended since the last scan. */

const os = require('os');
const { fs, fsp, path, readJSON, writeJSON, dayKey } = require('./util');

const HOME = path.join(os.homedir(), '.claude');
const PROJECTS = path.join(HOME, 'projects');
const SESSIONS = path.join(HOME, 'sessions');
const SETTINGS = path.join(HOME, 'settings.json');

const WEEK_MS = 8 * 864e5;
const BLOCK_MS = 5 * 3600e3;

/* ── incremental transcript index ── */
const files = new Map();     // file -> { size, rest, sessionId, project }
const sessions = new Map();  // sessionId -> { file, cwd, branch, model, title, lastPrompt, lastAt, ctx, tokens, lastType, stop }
let events = [];             // { t, tok, sid } — usage events from the last ~8 days
const cwds = new Map();      // lowercased cwd -> cwd as written

function walk(dir, out = []) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

function ingest(rec, meta) {
  const sid = rec.sessionId || meta.sessionId;
  let s = sessions.get(sid);
  if (!s) { s = { file: meta.file, tokens: 0, subagent: meta.file.includes(`${path.sep}subagents${path.sep}`) }; sessions.set(sid, s); }
  if (rec.cwd) { s.cwd = rec.cwd; const k = rec.cwd.toLowerCase(); if (!cwds.has(k)) cwds.set(k, rec.cwd); }
  if (rec.gitBranch) s.branch = rec.gitBranch;
  if (rec.type === 'ai-title' && rec.aiTitle) s.title = rec.aiTitle;
  if (rec.type === 'last-prompt' && rec.lastPrompt) s.lastPrompt = rec.lastPrompt;

  const ts = rec.timestamp ? Date.parse(rec.timestamp) : NaN;
  if (!isNaN(ts)) {
    if (rec.type === 'user' || rec.type === 'assistant') { s.lastAt = Math.max(s.lastAt || 0, ts); s.lastType = rec.type; }
    if (rec.type === 'user' && rec.message && typeof rec.message.content === 'string' && !rec.isMeta
        && !rec.message.content.startsWith('<')) {
      s.lastPrompt = rec.message.content;
    }
  }
  const m = rec.message;
  if (rec.type === 'assistant' && m && m.usage) {
    const u = m.usage;
    const input = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    const tok = input + (u.output_tokens || 0);
    s.ctx = input;                       // context size of the latest turn
    s.model = (m.model || s.model || '').replace(/-\d{8}$/, '');
    s.stop = m.stop_reason || null;
    s.tokens += tok;
    if (!isNaN(ts) && Date.now() - ts < WEEK_MS) events.push({ t: ts, tok, sid });
  }
}

async function scan() {
  const list = walk(PROJECTS);
  let since = Date.now();
  for (const file of list) {
    // let timers and sockets breathe: parsing megabytes of transcripts must not stall fetches
    if (Date.now() - since > 40) { await new Promise(setImmediate); since = Date.now(); }
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    let f = files.get(file);
    if (!f) {
      f = { size: 0, rest: '', sessionId: path.basename(file, '.jsonl') };
      files.set(file, f);
      // skip ancient transcripts' bodies, but still learn their cwd cheaply
      // nothing here needs transcripts older than the window we report on
      if (Date.now() - st.mtimeMs > WEEK_MS) {
        f.size = st.size;
        try {
          const fd = fs.openSync(file, 'r');
          const buf = Buffer.alloc(Math.min(st.size, 16384));
          fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
          const cwd = (buf.toString('utf8').match(/"cwd":"((?:[^"\\]|\\.)*)"/) || [])[1];
          if (cwd) { const c = JSON.parse(`"${cwd}"`); cwds.set(c.toLowerCase(), c); }
        } catch {}
        continue;
      }
    }
    if (st.size === f.size) continue;
    if (st.size < f.size) { f.size = 0; f.rest = ''; }   // rewritten
    let chunk;
    try {
      const fd = await fsp.open(file, 'r');
      const len = st.size - f.size;
      const buf = Buffer.alloc(len);
      await fd.read(buf, 0, len, f.size);
      await fd.close();
      chunk = f.rest + buf.toString('utf8');
    } catch { continue; }
    f.size = st.size;
    const lines = chunk.split('\n');
    f.rest = lines.pop();                // partial trailing line waits for the next scan
    for (const line of lines) {
      if (!line || line.charCodeAt(0) !== 123) continue;
      let rec;
      try { rec = JSON.parse(line); } catch { continue; }
      ingest(rec, { file, sessionId: f.sessionId });
    }
  }
  const cut = Date.now() - WEEK_MS;
  events = events.filter((e) => e.t >= cut);
}

let scanning = null, scannedAt = 0, everScanned = false;
/** Only the very first caller waits for a scan. After that the answer comes from the last
    scan and a refresh runs behind it — scanning megabytes of transcripts must never hold up a request. */
async function fresh(maxAge = 8000) {
  if (Date.now() - scannedAt < maxAge && everScanned) return;
  if (!scanning) scanning = scan().finally(() => { scanning = null; scannedAt = Date.now(); everScanned = true; });
  if (!everScanned) await scanning;
}

/* ── limits ── */

const DATA_DIR = path.join(__dirname, '..', 'data');
const LIMITS_FILE = path.join(DATA_DIR, 'limits.json');
const LIVE_DIR = path.join(DATA_DIR, 'live');

/** ccusage-style 5h blocks: a block opens at the hour of its first message and lasts 5h */
function blocks(evts) {
  const sorted = [...evts].sort((a, b) => a.t - b.t);
  const out = [];
  let cur = null;
  for (const e of sorted) {
    if (!cur || e.t >= cur.start + BLOCK_MS) {
      const d = new Date(e.t); d.setMinutes(0, 0, 0);
      cur = { start: d.getTime(), end: d.getTime() + BLOCK_MS, tok: 0, first: e.t, last: e.t, msgs: 0 };
      out.push(cur);
    }
    cur.tok += e.tok; cur.last = e.t; cur.msgs++;
  }
  return out;
}

async function limits() {
  await fresh();
  const now = Date.now();
  const bl = blocks(events);
  const active = bl.length && now < bl[bl.length - 1].end ? bl[bl.length - 1] : null;
  const past = bl.filter((b) => b !== active);
  const biggest = past.reduce((m, b) => Math.max(m, b.tok), 0);

  let burn = 0, projected = null;
  if (active) {
    const mins = Math.max(1, (now - active.first) / 60000);
    burn = active.tok / mins;                                  // tokens / minute
    projected = active.tok + burn * ((active.end - now) / 60000);
  }

  // week: tokens per day for the last 7 days
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i); d.setHours(0, 0, 0, 0);
    days.push({ date: dayKey(d), start: d.getTime(), tok: 0 });
  }
  for (const e of events) {
    const day = days.find((d) => e.t >= d.start && e.t < d.start + 864e5);
    if (day) day.tok += e.tok;
  }

  // hours of today, for a tiny intraday chart
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const hours = new Array(24).fill(0);
  for (const e of events) if (e.t >= today0.getTime()) hours[new Date(e.t).getHours()] += e.tok;

  const real = await readJSON(LIMITS_FILE, null);
  const settings = await readJSON(SETTINGS, {});
  const hook = !!(settings.statusLine && String(settings.statusLine.command || '').includes('statusline.js'));

  return {
    real: real && real.rate_limits ? { ...real.rate_limits, updatedAt: real.updatedAt } : null,
    hook,
    otherStatusLine: !!settings.statusLine && !hook,
    block: active ? { start: active.start, end: active.end, tok: active.tok, msgs: active.msgs, burn, projected } : null,
    biggestBlock: biggest,
    blocks: bl.slice(-12).map((b) => ({ start: b.start, tok: b.tok })),
    week: days.map(({ date, tok }) => ({ date, tok })),
    weekTotal: days.reduce((n, d) => n + d.tok, 0),
    hours,
  };
}

/** add our statusline hook to ~/.claude/settings.json (only if no status line exists) */
async function installHook(scriptPath) {
  let raw = '{}';
  try { raw = await fsp.readFile(SETTINGS, 'utf8'); } catch {}
  let s;
  try { s = JSON.parse(raw); } catch { return { ok: false, error: 'settings.json is not valid JSON — not touching it' }; }
  if (s.statusLine) {
    return String(s.statusLine.command || '').includes('statusline.js')
      ? { ok: true, already: true }
      : { ok: false, error: 'you already have a custom statusLine — add the dashboard hook to it manually (see README)' };
  }
  await fsp.writeFile(SETTINGS + '.lifeos-backup', raw, 'utf8');
  s.statusLine = { type: 'command', command: `node "${scriptPath.replace(/\\/g, '/')}"` };
  await fsp.writeFile(SETTINGS, JSON.stringify(s, null, 2), 'utf8');
  return { ok: true, backup: SETTINGS + '.lifeos-backup' };
}

/* ── agents ── */

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** Opus/Sonnet 4.6+ run with a 1M window; if the context already exceeds 200K it must be the big one */
const ctxSize = (tok, known) => known || (tok > 200000 ? 1000000 : 200000);

async function agents() {
  await fresh();
  let reg = [];
  try { reg = fs.readdirSync(SESSIONS).filter((f) => /^\d+\.json$/.test(f)); } catch {}
  const live = new Map();
  try {
    for (const f of fs.readdirSync(LIVE_DIR)) {
      const j = await readJSON(path.join(LIVE_DIR, f), null);
      if (j && j.session_id) live.set(j.session_id, j);
    }
  } catch {}

  const now = Date.now();
  const seen = new Set();
  const out = [];
  for (const f of reg) {
    const j = await readJSON(path.join(SESSIONS, f), null);   // .key files are never read
    if (!j || !j.sessionId) continue;
    const up = alive(j.pid);
    seen.add(j.sessionId);
    const t = sessions.get(j.sessionId) || {};
    const lv = live.get(j.sessionId);
    let state = !up ? 'ended' : j.status === 'busy' ? 'working' : j.status === 'idle' ? 'idle' : (j.status || 'unknown');
    // idle right after finishing work = your turn
    if (state === 'idle' && t.lastType === 'assistant' && now - (t.lastAt || 0) < 30 * 60000) state = 'done';
    out.push({
      id: j.sessionId, pid: j.pid, alive: up, state, rawStatus: j.status,
      name: t.title || j.name, project: path.basename(j.cwd || t.cwd || '') || '~', cwd: j.cwd || t.cwd,
      branch: t.branch || null, model: (lv && lv.model) || t.model || null,
      ctxPct: lv && lv.context_pct != null ? lv.context_pct : t.ctx ? Math.round(t.ctx / ctxSize(t.ctx, lv && lv.context_size) * 100) : null,
      ctxTok: t.ctx || 0, cost: lv ? lv.cost : null,
      prompt: t.lastPrompt ? t.lastPrompt.replace(/\s+/g, ' ').slice(0, 240) : '',
      entry: j.entrypoint, since: j.statusUpdatedAt || j.updatedAt, startedAt: j.startedAt,
      lastAt: t.lastAt || null, tokens: t.tokens || 0,
    });
  }
  // recently active transcripts without a live registry entry (closed sessions)
  for (const [sid, s] of sessions) {
    if (seen.has(sid) || s.subagent || !s.lastAt || now - s.lastAt > 12 * 3600e3) continue;
    out.push({
      id: sid, alive: false, state: 'ended', name: s.title || (s.lastPrompt || '').slice(0, 40) || sid.slice(0, 8),
      project: path.basename(s.cwd || '') || '~', cwd: s.cwd, branch: s.branch, model: s.model,
      ctxPct: s.ctx ? Math.round(s.ctx / ctxSize(s.ctx) * 100) : null, ctxTok: s.ctx || 0,
      prompt: (s.lastPrompt || '').replace(/\s+/g, ' ').slice(0, 240), since: s.lastAt, lastAt: s.lastAt, tokens: s.tokens,
    });
  }
  const rank = { needs: 0, done: 1, working: 2, idle: 3, unknown: 4, ended: 5 };
  out.sort((a, b) => (rank[a.state] ?? 0.5) - (rank[b.state] ?? 0.5) || (b.lastAt || 0) - (a.lastAt || 0));
  return { agents: out.slice(0, 24), at: now };
}

/* ── active time: minutes with Claude activity, per day & project ── */

async function activity() {
  await fresh();
  const GAP = 15 * 60000;
  const bySid = new Map();
  for (const e of events) { if (!bySid.has(e.sid)) bySid.set(e.sid, []); bySid.get(e.sid).push(e.t); }
  const perDay = new Map(), perProject = new Map();
  // merge all timestamps first so parallel sessions don't double-count wall time
  const all = events.map((e) => e.t).sort((a, b) => a - b);
  for (let i = 1; i < all.length; i++) {
    const gap = all[i] - all[i - 1];
    if (gap <= GAP) { const k = dayKey(all[i]); perDay.set(k, (perDay.get(k) || 0) + gap); }
  }
  for (const [sid, ts] of bySid) {
    ts.sort((a, b) => a - b);
    const proj = path.basename((sessions.get(sid) || {}).cwd || '') || '~';
    for (let i = 1; i < ts.length; i++) {
      const gap = ts[i] - ts[i - 1];
      if (gap <= GAP) perProject.set(proj, (perProject.get(proj) || 0) + gap);
    }
  }
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    days.push({ date: dayKey(d), mins: Math.round((perDay.get(dayKey(d)) || 0) / 60000) });
  }
  const projects = [...perProject.entries()].map(([name, ms]) => ({ name, mins: Math.round(ms / 60000) }))
    .filter((p) => p.mins > 0).sort((a, b) => b.mins - a.mins).slice(0, 8);
  return { days, projects };
}

/** every directory Claude has worked in — the repo panel's discovery source */
async function knownDirs() { await fresh(30000); return [...cwds.values()]; }

module.exports = { limits, agents, activity, installHook, knownDirs, LIMITS_FILE, LIVE_DIR };
