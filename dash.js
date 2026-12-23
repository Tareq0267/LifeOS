#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const os = require('os');

const ROOT = __dirname;
const CONFIG_FILE = path.join(ROOT, 'config.json');
// first run: config.json is yours (the dashboard writes to it), so it starts as a copy of the example
if (!fs.existsSync(CONFIG_FILE)) fs.copyFileSync(path.join(ROOT, 'config.example.json'), CONFIG_FILE);
const CFG = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
const env = require('./lib/env');
const ENV_FILE = path.join(ROOT, '.env');
env.load(ENV_FILE);
const movedSecrets = env.migrate(CFG, CONFIG_FILE, ENV_FILE);   // secrets never stay in config.json
env.apply(CFG);

const claude = require('./lib/claude');
const repos = require('./lib/repos');
const ports = require('./lib/ports');
const github = require('./lib/github');
const system = require('./lib/system');
const services = require('./lib/services');
const commands = require('./lib/commands');
const calendar = require('./lib/calendar');
const weather = require('./lib/weather');
const wakatime = require('./lib/wakatime');
const articles = require('./lib/articles');
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.LIFEOS_PORT) || CFG.port || 7777;   // env override lets a second copy run for testing
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;

const CLAUDE_PROJECTS = path.join(os.homedir(), '.claude', 'projects');
const CODEX_HOME = path.join(os.homedir(), '.codex');

/* ---------- tiny helpers ---------- */

function sendJSON(res, obj, code = 200) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit = 1024 * 512) {
  return new Promise((resolve, reject) => {
    let n = 0;
    const chunks = [];
    req.on('data', (c) => {
      n += c.length;
      if (n > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Cache wrapper: ttl in ms, single-flight, stale-while-revalidate.
// Once there is a value, callers get it straight away and the refresh happens behind them.
function cached(ttl, fn) {
  let at = 0, val = null, inflight = null;
  const refresh = () => {
    if (!inflight) inflight = (async () => { try { val = await fn(); at = Date.now(); return val; } finally { inflight = null; } })();
    return inflight;
  };
  return async (force) => {
    if (!force && val) {
      if (Date.now() - at >= ttl) refresh().catch(() => {});
      return val;
    }
    return refresh();
  };
}

const dayKey = (d) => {
  const dt = (d instanceof Date) ? d : new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

/* ---------- AI usage: parse Claude Code transcripts ---------- */

function walkFiles(dir, ext, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, ext, out);
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out;
}

function prettyProject(name) {
  // "c--Users-you-PycharmProjects-Avicenna" -> "AVICENNA"
  const parts = name.split('-').filter(Boolean);
  return (parts[parts.length - 1] || name).toUpperCase();
}

const readUsage = cached(60000, async () => {
  const files = walkFiles(CLAUDE_PROJECTS, '.jsonl');
  const byDay = new Map();
  const byModel = new Map();
  const byProject = new Map();
  const byHour = new Array(24).fill(0);
  const totals = { in: 0, out: 0, cacheRead: 0, cacheWrite: 0, think: 0, msgs: 0, sessions: 0 };
  let firstTs = null, lastTs = null;

  let breathe = Date.now();
  for (const file of files) {
    if (Date.now() - breathe > 40) { await new Promise(setImmediate); breathe = Date.now(); }   // yield so the rest of the server keeps responding
    const project = prettyProject(path.basename(path.dirname(file)));
    let text;
    try { text = await fsp.readFile(file, 'utf8'); } catch { continue; }
    let touched = false;

    for (const line of text.split('\n')) {
      if (!line || line.charCodeAt(0) !== 123) continue;
      if (line.indexOf('"usage"') === -1) continue;
      let rec;
      try { rec = JSON.parse(line); } catch { continue; }
      const u = rec && rec.message && rec.message.usage;
      if (!u) continue;

      const ts = rec.timestamp ? new Date(rec.timestamp) : null;
      if (!ts || isNaN(ts)) continue;
      if (!firstTs || ts < firstTs) firstTs = ts;
      if (!lastTs || ts > lastTs) lastTs = ts;

      const inTok = u.input_tokens || 0;
      const outTok = u.output_tokens || 0;
      const cr = u.cache_read_input_tokens || 0;
      const cw = u.cache_creation_input_tokens || 0;
      const th = (u.output_tokens_details && u.output_tokens_details.thinking_tokens) || 0;

      const k = dayKey(ts);
      const d = byDay.get(k) || { in: 0, out: 0, cacheRead: 0, cacheWrite: 0, think: 0, msgs: 0 };
      d.in += inTok; d.out += outTok; d.cacheRead += cr; d.cacheWrite += cw; d.think += th; d.msgs++;
      byDay.set(k, d);

      byHour[ts.getHours()] += inTok + outTok + cr + cw;

      const model = (rec.message.model || 'unknown').replace(/-\d{8}$/, '');
      byModel.set(model, (byModel.get(model) || 0) + inTok + outTok + cr + cw);

      const p = byProject.get(project) || { tokens: 0, msgs: 0 };
      p.tokens += inTok + outTok + cr + cw; p.msgs++;
      byProject.set(project, p);

      totals.in += inTok; totals.out += outTok; totals.cacheRead += cr;
      totals.cacheWrite += cw; totals.think += th; totals.msgs++;
      touched = true;
    }
    if (touched) totals.sessions++;
  }

  const codex = readCodexUsage();

  const days = [...byDay.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1)
    .map(([date, v]) => ({ date, ...v, total: v.in + v.out + v.cacheRead + v.cacheWrite }));

  return {
    claude: {
      totals,
      days,
      hours: byHour,
      models: [...byModel.entries()].map(([name, tokens]) => ({ name, tokens })).sort((a, b) => b.tokens - a.tokens),
      projects: [...byProject.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.tokens - a.tokens).slice(0, 8),
      first: firstTs ? firstTs.toISOString() : null,
      last: lastTs ? lastTs.toISOString() : null,
      files: files.length,
    },
    codex,
    generated: new Date().toISOString(),
  };
});

function readCodexUsage() {
  // Codex CLI keeps sqlite stores plus (older builds) jsonl sessions.
  // Read what actually exists and report honestly when the footprint is thin.
  const out = { available: false, sessions: 0, msgs: 0, tokens: 0, days: [], note: '' };
  if (!fs.existsSync(CODEX_HOME)) { out.note = 'no ~/.codex directory'; return out; }

  const jsonl = walkFiles(CODEX_HOME, '.jsonl');
  out.sessions = jsonl.length;
  const byDay = new Map();

  for (const f of jsonl) {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
    for (const line of text.split('\n')) {
      if (!line || line.charCodeAt(0) !== 123) continue;
      let rec;
      try { rec = JSON.parse(line); } catch { continue; }
      const u = rec.usage || (rec.response && rec.response.usage) || null;
      const ts = rec.timestamp || rec.created_at || rec.time || null;
      if (u) {
        const t = (u.total_tokens || 0) ||
          ((u.input_tokens || u.prompt_tokens || 0) + (u.output_tokens || u.completion_tokens || 0));
        out.tokens += t;
        if (ts) {
          const k = dayKey(ts);
          byDay.set(k, (byDay.get(k) || 0) + t);
        }
      }
      if (rec.type === 'message' || rec.role) out.msgs++;
    }
  }

  let sqlites = [];
  try { sqlites = fs.readdirSync(CODEX_HOME).filter((f) => f.endsWith('.sqlite')); } catch {}
  out.available = jsonl.length > 0 || sqlites.length > 0;
  out.days = [...byDay.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([date, tokens]) => ({ date, tokens }));
  if (out.tokens === 0) {
    out.note = sqlites.length
      ? `${sqlites.length} local stores, no token log exposed`
      : 'installed, no usage recorded locally';
  }
  return out;
}

/* ---------- GitHub contribution heatmap ---------- */

const readGithub = cached(15 * 60000, async () => {
  const user = CFG.github_user;
  const url = `https://github.com/users/${encodeURIComponent(user)}/contributions`;
  const r = await fetch(url, { headers: { 'User-Agent': 'life-dashboard' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`github returned ${r.status}`);
  const html = await r.text();

  // counts live in a tooltip keyed by cell id
  const counts = new Map();
  const tipRe = /<tool-tip[^>]*for="(contribution-day-component-\d+-\d+)"[^>]*>([^<]*)<\/tool-tip>/g;
  let m;
  while ((m = tipRe.exec(html))) {
    const txt = m[2];
    const num = /^No contributions/i.test(txt) ? 0 : parseInt(txt, 10);
    counts.set(m[1], isNaN(num) ? 0 : num);
  }

  const days = [];
  const seen = new Set();
  const push = (date, level, id) => {
    if (seen.has(date)) return;
    seen.add(date);
    days.push({ date, level: Number(level), count: counts.get(id) ?? 0 });
  };

  const cellRe = /data-date="(\d{4}-\d{2}-\d{2})"\s+id="(contribution-day-component-\d+-\d+)"\s+data-level="(\d)"/g;
  while ((m = cellRe.exec(html))) push(m[1], m[3], m[2]);

  if (!days.length) {
    // fallback for a different attribute order
    const loose = /<td[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*>/g;
    while ((m = loose.exec(html))) {
      const tag = m[0];
      const id = (tag.match(/id="(contribution-day-component-\d+-\d+)"/) || [])[1] || '';
      const lvl = (tag.match(/data-level="(\d)"/) || [])[1] || '0';
      push(m[1], lvl, id);
    }
  }

  days.sort((a, b) => a.date < b.date ? -1 : 1);

  const totalMatch = html.match(/([\d,]+)\s*\n?\s*contributions?\s*\n?\s*in the last year/i);
  const total = totalMatch
    ? parseInt(totalMatch[1].replace(/,/g, ''), 10)
    : days.reduce((s, d) => s + d.count, 0);

  let best = 0, run = 0;
  for (const d of days) {
    if (d.count > 0) { run++; if (run > best) best = run; } else run = 0;
  }

  // current streak: walk backwards, today not yet committed doesn't break it
  let cur = 0;
  const today = dayKey(new Date());
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) cur++;
    else if (days[i].date === today) continue;
    else break;
  }

  const busiest = days.reduce((a, b) => (!a || b.count > a.count ? b : a), null);

  return {
    user, total, days,
    currentStreak: cur,
    bestStreak: best,
    activeDays: days.filter((d) => d.count > 0).length,
    busiest,
    generated: new Date().toISOString(),
  };
});

/* ---------- News ---------- */

function stripTags(s) {
  return s.replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
    .trim();
}

async function fetchRSS(feed) {
  const r = await fetch(feed.url, {
    headers: { 'User-Agent': 'life-dashboard' },
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw new Error(`${feed.name} ${r.status}`);
  const xml = await r.text();
  const items = [];
  const blocks = xml.split(/<(?:item|entry)[\s>]/i).slice(1);
  for (const b of blocks.slice(0, 12)) {
    const title = (b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
    let link = (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1];
    if (!link) link = (b.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1];
    const date = (b.match(/<(?:pubDate|published|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i) || [])[1];
    if (!title) continue;
    const t = date ? new Date(stripTags(date)).getTime() : null;
    const clean = articles.decodeEntities(stripTags(title));
    const extra = articles.rssExtras(b, clean);
    const url = link ? stripTags(link) : null;
    items.push({
      source: feed.name,
      title: clean,
      url,
      time: (t && !isNaN(t)) ? t : null,
      summary: extra.summary,
      image: extra.image,
      author: extra.author,
      // lobsters' <comments> is its discussion page; the story link is the article itself
      discuss: extra.comments && extra.comments !== url ? extra.comments : null,
    });
  }
  return items;
}

async function fetchTrending(feed) {
  const r = await fetch('https://github.com/trending' + (feed.language ? '/' + encodeURIComponent(feed.language) : '') + '?since=daily', {
    headers: { 'User-Agent': 'life-dashboard' }, signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`trending ${r.status}`);
  const html = await r.text();
  return html.split('<article class="Box-row">').slice(1, 13).map((b) => {
    const href = (b.match(/<h2[^>]*>\s*<a[^>]*href="(\/[^"]+)"/) || [])[1];
    if (!href) return null;
    const desc = stripTags((b.match(/<p class="col-9[^"]*">([\s\S]*?)<\/p>/) || [])[1] || '');
    const today = parseInt(((b.match(/([\d,]+) stars? today/) || [])[1] || '0').replace(/,/g, ''), 10);
    const lang = stripTags((b.match(/itemprop="programmingLanguage">([^<]+)</) || [])[1] || '');
    return {
      source: feed.name, title: href.slice(1) + (desc ? ' — ' + desc : ''), url: 'https://github.com' + href,
      summary: desc ? [desc] : [],
      time: null, stars: today, lang,
    };
  }).filter(Boolean);
}

async function fetchHN() {
  const idsRes = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json', { signal: AbortSignal.timeout(9000) });
  const ids = await idsRes.json();
  const top = ids.slice(0, 12);
  const stories = await Promise.all(top.map(async (id) => {
    try {
      const s = await (await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { signal: AbortSignal.timeout(7000) })).json();
      if (!s || !s.title) return null;
      return {
        source: 'HACKERNEWS',
        title: s.title,
        url: s.url || `https://news.ycombinator.com/item?id=${id}`,
        discuss: `https://news.ycombinator.com/item?id=${id}`,
        author: s.by || null,
        summary: s.text ? articles.summarize(articles.htmlToParagraphs(s.text), s.title) : [],
        time: s.time ? s.time * 1000 : null,
        score: s.score || 0,
        comments: s.descendants || 0,
      };
    } catch { return null; }
  }));
  return stories.filter(Boolean);
}

const readNews = cached(10 * 60000, async () => {
  const feeds = CFG.news_feeds || [];
  const results = await Promise.allSettled(feeds.map((f) => f.type === 'hn' ? fetchHN() : f.type === 'gh-trending' ? fetchTrending(f) : fetchRSS(f)));
  const items = [];
  const sources = [];
  results.forEach((r, i) => {
    const name = feeds[i].name;
    const group = feeds[i].group || 'TECH';
    if (r.status === 'fulfilled') {
      for (const it of r.value) it.group = group;
      items.push(...r.value);
      sources.push({ name, group, ok: true, count: r.value.length });
    } else {
      sources.push({ name, group, ok: false, error: String((r.reason && r.reason.message) || r.reason) });
    }
  });

  // "for you" ranking: recency + HN score, then round-robin so one feed can't dominate
  const now = Date.now();
  for (const it of items) {
    const ageH = it.time ? (now - it.time) / 3.6e6 : 48;
    it.rank = (it.score ? Math.log10(it.score + 1) * 2 : it.stars ? Math.log10(it.stars + 1) * 1.4 : 1) + Math.max(0, 4 - ageH / 6);
  }
  items.sort((a, b) => b.rank - a.rank);

  const perSource = new Map();
  const feed = [];
  for (const it of items) {
    const n = perSource.get(it.source) || 0;
    if (n >= 5) continue;
    perSource.set(it.source, n + 1);
    feed.push(it);
  }

  const groups = [...new Set(feeds.map((f) => f.group || 'TECH'))];
  articles.registerItems(items);
  return { items: feed.slice(0, 60), sources, groups, generated: new Date().toISOString() };
});

/* ---------- Journal ---------- */

const JOURNAL = path.join(DATA, 'journal.json');

async function loadJournal() {
  try { return JSON.parse(await fsp.readFile(JOURNAL, 'utf8')); } catch { return {}; }
}
async function saveJournal(j) {
  await fsp.mkdir(DATA, { recursive: true });
  await fsp.writeFile(JOURNAL, JSON.stringify(j, null, 2), 'utf8');
}

/* ---------- Claude chat bridge (read-only: tools disabled) ---------- */

const CHAT_LOG = path.join(DATA, 'chat.json');

/** CLAUDE_BIN from .env, else the newest Claude Code VS Code extension's binary */
function claudeBin() {
  if (CFG.claude_bin && fs.existsSync(CFG.claude_bin)) return CFG.claude_bin;
  const ext = path.join(os.homedir(), '.vscode', 'extensions');
  let dirs = [];
  try { dirs = fs.readdirSync(ext).filter((d) => d.startsWith('anthropic.claude-code-')); } catch {}
  const ver = (d) => (d.match(/(\d+)\.(\d+)\.(\d+)/) || []).slice(1).map(Number);
  dirs.sort((a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (y[i] || 0) - (x[i] || 0); return 0; });
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
  for (const d of dirs) {
    const bin = path.join(ext, d, 'resources', 'native-binary', exe);
    if (fs.existsSync(bin)) return bin;
  }
  // the standalone CLI: on PATH, or where its installer puts it
  const onPath = (process.env.PATH || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe));
  const usual = [path.join(os.homedir(), '.local', 'bin', exe), path.join(os.homedir(), '.claude', 'local', exe)];
  return [...onPath, ...usual].find((b) => { try { return fs.statSync(b).isFile(); } catch { return false; } }) || null;
}

function askClaude(prompt) {
  return new Promise((resolve) => {
    const bin = claudeBin();
    if (!bin) {
      return resolve({ ok: false, text: 'claude binary not found — install the Claude Code VS Code extension, or set CLAUDE_BIN in .env' });
    }
    const args = ['-p', prompt, '--allowed-tools', '', '--model', CFG.claude_model || 'claude-haiku-4-5-20251001'];
    const child = spawn(bin, args, { cwd: ROOT, windowsHide: true });
    let out = '', err = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false, text: 'timed out after 120s' });
    }, 120000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, text: `spawn failed: ${e.message}` }); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const text = out.trim() || err.trim() || `(no output, exit ${code})`;
      resolve({ ok: code === 0, text });
    });
  });
}

/* ---------- Spotify (Authorization Code + PKCE) ---------- */

const TOKENS = path.join(DATA, 'spotify-tokens.json');
const SCOPES = [
  'user-read-currently-playing',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-recently-played',
  'user-top-read',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
].join(' ');
const LIBRARY_SCOPES = ['playlist-read-private', 'user-library-read'];

let pkceVerifier = null;

function b64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function loadTokens() {
  try { return JSON.parse(await fsp.readFile(TOKENS, 'utf8')); } catch { return null; }
}
async function storeTokens(t) {
  await fsp.mkdir(DATA, { recursive: true });
  await fsp.writeFile(TOKENS, JSON.stringify(t, null, 2), 'utf8');
}

async function spotifyToken() {
  const t = await loadTokens();
  if (!t) return null;
  if (Date.now() < (t.expires_at || 0) - 30000) return t.access_token;
  if (!t.refresh_token) return null;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: t.refresh_token,
    client_id: CFG.spotify_client_id,
  });
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!r.ok) return null;
  const j = await r.json();
  const next = {
    access_token: j.access_token,
    refresh_token: j.refresh_token || t.refresh_token,
    expires_at: Date.now() + (j.expires_in || 3600) * 1000,
    scope: j.scope || t.scope || '',
  };
  await storeTokens(next);
  return next.access_token;
}

async function spotifyAPI(endpoint, opts = {}) {
  const token = await spotifyToken();
  if (!token) return { status: 401, data: null };
  const r = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (r.status === 204) return { status: 204, data: null };
  // error bodies are sometimes plain text, not JSON — keep the raw text either way
  const raw = await r.text();
  let data = null;
  try { data = JSON.parse(raw); } catch {}
  return { status: r.status, data, raw };
}

/* ── spotify library: playlists + their tracks (cached 5 min) ── */
const libraryCache = new Map();
async function hasLibraryScopes() {
  const t = await loadTokens();
  if (!t) return false;
  // tokens saved before these scopes existed have no scope record → ask to reconnect
  return LIBRARY_SCOPES.every((sc) => (t.scope || '').split(' ').includes(sc));
}
const pickImage = (imgs) => {
  if (!imgs || !imgs.length) return null;
  const ok = [...imgs].filter((i) => !i.width || i.width >= 150).sort((a, b) => (a.width || 999) - (b.width || 999));
  return (ok[0] || imgs[0]).url;
};

async function spotifyPlaylists(force) {
  if (!CFG.spotify_client_id) return { error: 'spotify not configured' };
  if (!(await hasLibraryScopes())) return { needsReconnect: true };
  const hit = libraryCache.get('playlists');
  if (!force && hit && Date.now() - hit.at < 5 * 60000) return hit.val;
  const items = [];
  let next = '/me/playlists?limit=50';
  for (let guard = 0; next && guard < 6; guard++) {
    const { status, data } = await spotifyAPI(next);
    if (status === 401 || status === 403) return { needsReconnect: status === 401, error: status === 403 ? 'spotify refused (403)' : null };
    if (status !== 200 || !data) return { error: `spotify ${status}` };
    for (const pl of data.items || []) {
      if (!pl) continue;
      items.push({
        id: pl.id, uri: pl.uri, name: pl.name, owner: pl.owner && pl.owner.display_name,
        tracks: (pl.tracks && pl.tracks.total) ?? (pl.items && pl.items.total) ?? null, image: pickImage(pl.images),
      });
    }
    next = data.next ? data.next.replace('https://api.spotify.com/v1', '') : null;
  }
  const liked = await spotifyAPI('/me/tracks?limit=1');
  const val = { items, liked: liked.status === 200 && liked.data ? liked.data.total : null, at: Date.now() };
  libraryCache.set('playlists', { at: Date.now(), val });
  return val;
}

async function spotifyPlaylistTracks(id, force) {
  if (!/^(liked|[A-Za-z0-9]{10,40})$/.test(id)) return { error: 'bad playlist id' };
  if (!(await hasLibraryScopes())) return { needsReconnect: true };
  const hit = libraryCache.get('pl:' + id);
  if (!force && hit && Date.now() - hit.at < 5 * 60000) return hit.val;
  const tracks = [];
  const take = (entry) => {
    const t = entry && (entry.track || entry.item);
    if (!t || !t.name || t.type === 'episode') return;
    tracks.push({ name: t.name, artist: (t.artists || []).map((a) => a.name).join(', '), uri: t.uri, ms: t.duration_ms || 0 });
  };
  let first = id === 'liked' ? '/me/tracks?limit=50' : `/playlists/${id}/items?limit=100`;
  let res0 = await spotifyAPI(first);
  if (id !== 'liked' && (res0.status === 404 || res0.status === 410)) {     // older API name
    first = `/playlists/${id}/tracks?limit=100`;
    res0 = await spotifyAPI(first);
  }
  if (res0.status === 403 || res0.status === 404) {
    return { error: 'spotify won\'t let apps read this playlist (spotify-made playlists are locked for developer apps)', tracks: [] };
  }
  if (res0.status !== 200 || !res0.data) return { error: `spotify ${res0.status}`, tracks: [] };
  let data = res0.data;
  for (let guard = 0; guard < 10; guard++) {
    (data.items || []).forEach(take);
    if (!data.next || tracks.length >= 1000) break;
    const r = await spotifyAPI(data.next.replace('https://api.spotify.com/v1', ''));
    if (r.status !== 200 || !r.data) break;
    data = r.data;
  }
  const val = { id, tracks, total: data.total ?? tracks.length, at: Date.now() };
  libraryCache.set('pl:' + id, { at: Date.now(), val });
  if (libraryCache.size > 60) libraryCache.delete(libraryCache.keys().next().value);
  return val;
}

const featureCache = new Map();
async function audioFeatures(id) {
  if (!id) return null;
  if (featureCache.has(id)) return featureCache.get(id);
  const { status, data } = await spotifyAPI(`/audio-features/${id}`);
  const v = (status === 200 && data) ? {
    energy: data.energy, tempo: data.tempo, danceability: data.danceability,
    valence: data.valence, loudness: data.loudness,
  } : null;
  featureCache.set(id, v);
  return v;
}

/* ---------- config editing from the UI ---------- */

const SETTABLE = ['github_token', 'wakatime_api_key', 'weather_city', 'github_user', 'spotify_client_id', 'claude_model', 'eink_flash'];
const LISTS = {
  calendars: (x) => x && typeof x.url === 'string' && /^(https?|webcal):\/\//i.test(x.url.trim())
    && { name: String(x.name || 'CAL').slice(0, 12).toUpperCase(), url: x.url.trim() },
  sites: (x) => {
    try { const u = new URL(String(x.url).trim()); return /^https?:$/.test(u.protocol) && { name: String(x.name || u.hostname).slice(0, 20), url: u.href }; } catch { return null; }
  },
  clocks: (x) => {
    try { new Intl.DateTimeFormat('en', { timeZone: x.tz }); return { name: String(x.name || x.tz.split('/').pop().replace(/_/g, ' ')).slice(0, 12).toUpperCase(), tz: x.tz }; } catch { return null; }
  },
};

function publicConfig() {
  const out = {};
  for (const [k, v] of Object.entries(CFG)) out[k] = /secret|token|key|client_id/i.test(k) ? (v ? '(set)' : '') : v;
  out.calendars = (CFG.calendars || []).map((c) => ({ name: c.name, url: '(set)' }));
  return out;
}

async function updateConfig(b) {
  if (b.op === 'set' && SETTABLE.includes(b.key)) {
    CFG[b.key] = typeof b.value === 'string' ? b.value.trim() : '';
    if (env.SECRETS[b.key]) env.setKeys(ENV_FILE, { [env.SECRETS[b.key]]: CFG[b.key] || null });
  } else if (b.op === 'add' && LISTS[b.list]) {
    const item = LISTS[b.list](b.item || {});
    if (!item) return { ok: false, error: 'that doesn\'t look like a valid ' + b.list.replace(/s$/, '') };
    CFG[b.list] = [...(CFG[b.list] || []), item];
  } else if (b.op === 'remove' && LISTS[b.list]) {
    CFG[b.list] = (CFG[b.list] || []).filter((_, i) => i !== Number(b.index));
  } else {
    return { ok: false, error: 'unsupported config change' };
  }
  if (env.PAIR_LISTS[b.list]) env.setList(ENV_FILE, b.list, CFG[b.list] || []);
  await fsp.writeFile(CONFIG_FILE, JSON.stringify(env.publicPart(CFG), null, 2) + '\n', 'utf8');
  return { ok: true, config: publicConfig() };
}

/** open a project folder in VS Code / Explorer / a terminal — only folders the dashboard already knows */
async function openPath(target, withApp) {
  if (typeof target !== 'string' || !target) return { ok: false, error: 'no path' };
  const known = new Set((await repos.knownPaths().catch(() => [])).map((x) => path.resolve(x).toLowerCase()));
  for (const a of (await claude.agents()).agents) if (a.cwd) known.add(path.resolve(a.cwd).toLowerCase());
  const abs = path.resolve(target);
  if (!known.has(abs.toLowerCase()) || !fs.existsSync(abs)) return { ok: false, error: 'unknown folder' };
  const opts = { detached: true, stdio: 'ignore', windowsHide: true, cwd: abs };
  // try each [bin, args] in turn until one starts
  const launch = (choices) => new Promise((resolve) => {
    const next = (i) => {
      if (i >= choices.length) return resolve({ ok: false, error: 'no app found to open it with' });
      const [bin, args] = choices[i];
      let child;
      try { child = spawn(bin, args, opts); } catch { return next(i + 1); }
      child.once('error', () => next(i + 1));
      child.once('spawn', () => { child.unref(); resolve({ ok: true }); });
    };
    next(0);
  });
  const P = process.platform;
  if (withApp === 'explorer') {
    return launch(P === 'win32' ? [['explorer.exe', [abs]]] : P === 'darwin' ? [['open', [abs]]] : [['xdg-open', [abs]]]);
  }
  if (withApp === 'terminal') {
    if (P === 'win32') return launch([['cmd.exe', ['/c', 'start', 'LIFE.OS', '/d', abs, 'cmd.exe']]]);
    if (P === 'darwin') return launch([['open', ['-a', 'Terminal', abs]]]);
    return launch([['x-terminal-emulator', []], ['gnome-terminal', [`--working-directory=${abs}`]], ['konsole', ['--workdir', abs]],
      ['xfce4-terminal', [`--working-directory=${abs}`]], ['kitty', ['--directory', abs]], ['alacritty', ['--working-directory', abs]], ['xterm', []]]);
  }
  if (P === 'win32') return launch([['cmd.exe', ['/c', 'code', abs]]]);
  return launch([['code', [abs]], ...(P === 'darwin' ? [['open', ['-a', 'Visual Studio Code', abs]]] : [])]);
}

/* ---------- static files ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(res, rel) {
  const base = path.join(ROOT, 'public');
  const file = path.join(base, rel);
  if (!file.startsWith(base)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(buf);
  });
}

/* ---------- router ---------- */

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = u.pathname;
  const force = u.searchParams.has('force');

  try {
    if (p === '/' || p === '/index.html') return serveStatic(res, 'index.html');
    if (/^\/([\w-]+\.(js|css)|fonts\/[\w-]+\.woff2)$/.test(p)) return serveStatic(res, p.slice(1));

    // Only this machine's own pages may talk to the API. A Host check stops DNS rebinding;
    // requiring a custom header on writes forces a CORS preflight no other site can pass.
    const host = (req.headers.host || '').toLowerCase();
    if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) { res.writeHead(403); return res.end('bad host'); }
    let body = null;
    if (req.method === 'POST' && p !== '/callback') {
      if (req.headers['x-lifeos'] !== '1') return sendJSON(res, { ok: false, error: 'missing x-lifeos header' }, 403);
      body = JSON.parse(await readBody(req) || '{}');
    }

    if (p === '/api/limits') return sendJSON(res, await claude.limits());
    if (p === '/api/limits/install' && body) return sendJSON(res, await claude.installHook(path.join(ROOT, 'statusline.js')));
    if (p === '/api/agents') return sendJSON(res, await claude.agents());
    if (p === '/api/activity') {
      const [act, waka, rp] = await Promise.all([claude.activity(), wakatime.status(CFG, force), repos.status(CFG).catch(() => null)]);
      return sendJSON(res, { claude: act, wakatime: waka, commits: rp ? rp.commitsPerDay : {} });
    }
    if (p === '/api/repos') return sendJSON(res, await repos.status(CFG, force));
    if (p === '/api/ports') return sendJSON(res, await ports.list(force));
    if (p === '/api/ports/kill' && body) return sendJSON(res, await ports.kill(Number(body.pid)));
    if (p === '/api/pulls') return sendJSON(res, await github.status(CFG, force));
    if (p === '/api/system') return sendJSON(res, system.snapshot());
    if (p === '/api/services') return sendJSON(res, await services.status(CFG, force));
    if (p === '/api/commands') return sendJSON(res, await commands.status(CFG, force));
    if (p === '/api/calendar') {
      const range = u.searchParams.has('from') ? { from: Number(u.searchParams.get('from')), to: Number(u.searchParams.get('to')) } : null;
      return sendJSON(res, await calendar.status(CFG, force, range));
    }
    if (p === '/api/weather') return sendJSON(res, { ...(await weather.status(CFG, force)), clocks: CFG.clocks || [] });
    if (p === '/api/open' && body) return sendJSON(res, await openPath(body.path, body.with));
    if (p === '/api/article') {
      if (!u.searchParams.get('u')) return sendJSON(res, { error: 'no url' }, 400);
      await readNews(false).catch(() => {});                // make sure the allowlist exists
      return sendJSON(res, await articles.pageMeta(u.searchParams.get('u')));
    }

    if (p === '/api/layout') {
      const file = path.join(DATA, 'layout.json');
      if (!body) return sendJSON(res, JSON.parse(await fsp.readFile(file, 'utf8').catch(() => 'null')));
      await fsp.mkdir(DATA, { recursive: true });
      await fsp.writeFile(file, JSON.stringify(body, null, 2));
      return sendJSON(res, { ok: true });
    }

    if (p === '/api/config') return sendJSON(res, body ? await updateConfig(body) : publicConfig());

    if (p === '/api/usage') return sendJSON(res, await readUsage(force));

    if (p === '/api/github') {
      try { return sendJSON(res, await readGithub(force)); }
      catch (e) { return sendJSON(res, { error: String(e.message), days: [], total: 0 }); }
    }

    if (p === '/api/news') {
      try { return sendJSON(res, await readNews(force)); }
      catch (e) { return sendJSON(res, { error: String(e.message), items: [], sources: [] }); }
    }

    if (p === '/api/journal' && req.method === 'GET') {
      const j = await loadJournal();
      const today = dayKey(new Date());
      return sendJSON(res, {
        today,
        entry: j[today] || '',
        all: Object.keys(j).sort().reverse().slice(0, 60).map((d) => ({ date: d, len: (j[d] || '').length })),
      });
    }

    if (p === '/api/journal' && req.method === 'POST') {
      const { date, entry } = body;
      const j = await loadJournal();
      const key = date || dayKey(new Date());
      if (entry && entry.trim()) j[key] = entry; else delete j[key];
      await saveJournal(j);
      return sendJSON(res, { ok: true, saved: key, at: new Date().toISOString() });
    }

    if (p === '/api/chat' && req.method === 'POST') {
      const { prompt } = body;
      if (!prompt || !prompt.trim()) return sendJSON(res, { ok: false, text: 'empty prompt' });
      const r = await askClaude(prompt.slice(0, 8000));
      try {
        const raw = await fsp.readFile(CHAT_LOG, 'utf8').catch(() => '[]');
        const log = JSON.parse(raw);
        log.push({ at: new Date().toISOString(), prompt, reply: r.text });
        await fsp.mkdir(DATA, { recursive: true });
        await fsp.writeFile(CHAT_LOG, JSON.stringify(log.slice(-200), null, 2));
      } catch {}
      return sendJSON(res, r);
    }

    /* ---- spotify ---- */

    if (p === '/api/spotify/login') {
      if (!CFG.spotify_client_id) return sendJSON(res, { error: 'no client id' }, 400);
      pkceVerifier = b64url(crypto.randomBytes(48));
      const challenge = b64url(crypto.createHash('sha256').update(pkceVerifier).digest());
      const auth = new URL('https://accounts.spotify.com/authorize');
      auth.searchParams.set('client_id', CFG.spotify_client_id);
      auth.searchParams.set('response_type', 'code');
      auth.searchParams.set('redirect_uri', REDIRECT_URI);
      auth.searchParams.set('scope', SCOPES);
      auth.searchParams.set('code_challenge_method', 'S256');
      auth.searchParams.set('code_challenge', challenge);
      res.writeHead(302, { Location: auth.toString() });
      return res.end();
    }

    if (p === '/callback') {
      const code = u.searchParams.get('code');
      if (!code || !pkceVerifier) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        return res.end('<pre>auth failed - start login again from the dashboard</pre>');
      }
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CFG.spotify_client_id,
        code_verifier: pkceVerifier,
      });
      const r = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      const j = await r.json();
      if (!j.access_token) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        return res.end(`<pre>${JSON.stringify(j, null, 2)}</pre>`);
      }
      await storeTokens({
        access_token: j.access_token,
        refresh_token: j.refresh_token,
        expires_at: Date.now() + j.expires_in * 1000,
        scope: j.scope || '',
      });
      libraryCache.clear();
      res.writeHead(302, { Location: '/' });
      return res.end();
    }

    if (p === '/api/spotify/now') {
      if (!CFG.spotify_client_id) return sendJSON(res, { state: 'unconfigured' });
      const token = await spotifyToken();
      if (!token) return sendJSON(res, { state: 'logged_out' });
      const { status, data, raw } = await spotifyAPI('/me/player');
      // Spotify blocks the whole Web API unless the app owner has Premium — surface
      // that instead of letting it look like an idle player.
      if (status === 403) {
        const msg = (data && data.error && data.error.message) || (raw || '').trim();
        return sendJSON(res, {
          state: 'blocked',
          reason: /premium/i.test(msg) ? 'premium_required' : 'forbidden',
          message: msg || 'Spotify refused the request (403)',
        });
      }
      if (status === 401) return sendJSON(res, { state: 'logged_out' });
      if (status === 204 || !data || !data.item) {
        const rec = await spotifyAPI('/me/player/recently-played?limit=5');
        return sendJSON(res, {
          state: 'idle',
          recent: ((rec.data && rec.data.items) || []).map((i) => ({
            name: i.track.name,
            artist: i.track.artists.map((a) => a.name).join(', '),
            album: i.track.album && i.track.album.name,
            art: i.track.album && i.track.album.images && i.track.album.images[0] && i.track.album.images[0].url,
            url: i.track.external_urls && i.track.external_urls.spotify,
            uri: i.track.uri,
            at: i.played_at,
          })),
        });
      }
      const t = data.item;
      const feats = await audioFeatures(t.id);
      return sendJSON(res, {
        state: data.is_playing ? 'playing' : 'paused',
        track: t.name || '--',
        artist: (t.artists || []).map((a) => a.name).join(', '),
        album: t.album && t.album.name,
        art: t.album && t.album.images && t.album.images[0] && t.album.images[0].url,
        progress: data.progress_ms || 0,
        duration: t.duration_ms || 0,
        device: data.device && data.device.name,
        volume: data.device && data.device.volume_percent,
        shuffle: data.shuffle_state,
        repeat: data.repeat_state,
        features: feats,
        url: t.external_urls && t.external_urls.spotify,
        uri: t.uri,
        context: data.context && data.context.uri,
      });
    }

    if (p === '/api/spotify/control' && req.method === 'POST') {
      const { action, value } = body;
      const map = {
        play: ['PUT', '/me/player/play'],
        pause: ['PUT', '/me/player/pause'],
        next: ['POST', '/me/player/next'],
        prev: ['POST', '/me/player/previous'],
        shuffle: ['PUT', `/me/player/shuffle?state=${value ? 'true' : 'false'}`],
        repeat: ['PUT', `/me/player/repeat?state=${['off', 'context', 'track'].includes(value) ? value : 'off'}`],
        volume: ['PUT', `/me/player/volume?volume_percent=${Math.max(0, Math.min(100, value | 0))}`],
        seek: ['PUT', `/me/player/seek?position_ms=${value | 0}`],
      };
      const URI = /^spotify:(playlist|album|track|user:[\w.-]+:collection):?[A-Za-z0-9]*$/;
      if (action === 'playContext') {
        const v = value || {};
        let payload = null;
        if (typeof v.context === 'string' && URI.test(v.context)) {
          payload = { context_uri: v.context };
          if (typeof v.track === 'string' && URI.test(v.track)) payload.offset = { uri: v.track };
        } else if (Array.isArray(v.uris) && v.uris.length && v.uris.every((x) => typeof x === 'string' && URI.test(x))) {
          payload = { uris: v.uris.slice(0, 100) };
        }
        if (!payload) return sendJSON(res, { ok: false, error: 'bad play request' }, 400);
        const { status, data } = await spotifyAPI('/me/player/play', { method: 'PUT', body: JSON.stringify(payload) });
        return sendJSON(res, { ok: status >= 200 && status < 300, status, premium: status !== 403, error: data && data.error && data.error.message });
      }
      const m = map[action];
      if (!m) return sendJSON(res, { ok: false, error: 'bad action' }, 400);
      const { status } = await spotifyAPI(m[1], { method: m[0] });
      // 403 from Spotify on playback control almost always means a free account
      return sendJSON(res, { ok: status >= 200 && status < 300, status, premium: status !== 403 });
    }

    // album art proxied same-origin so the ASCII converter can read pixels
    if (p === '/api/art') {
      const src = u.searchParams.get('u') || '';
      let target;
      try { target = new URL(src); } catch { res.writeHead(400); return res.end('bad url'); }
      const allowed = /(^|\.)scdn\.co$|(^|\.)spotifycdn\.com$|^avatars\.githubusercontent\.com$/.test(target.hostname)
        || (target.hostname === 'github.com' && /^\/[\w-]+\.png$/.test(target.pathname))
        || articles.imageAllowed(target.href) || articles.imageAllowed(src);
      if (target.protocol !== 'https:' || !allowed) {
        res.writeHead(403); return res.end('host not allowed');
      }
      const img = await fetch(target, { signal: AbortSignal.timeout(8000) });
      if (!img.ok) { res.writeHead(502); return res.end('fetch failed'); }
      const buf = Buffer.from(await img.arrayBuffer());
      res.writeHead(200, {
        'Content-Type': img.headers.get('content-type') || 'image/jpeg',
        'Content-Length': buf.length,
        'Cache-Control': 'public, max-age=3600',
      });
      return res.end(buf);
    }

    if (p === '/api/spotify/playlists') return sendJSON(res, await spotifyPlaylists(force));
    if (p === '/api/spotify/playlist') return sendJSON(res, await spotifyPlaylistTracks(u.searchParams.get('id') || '', force));

    if (p === '/api/spotify/top') {
      const { status, data } = await spotifyAPI('/me/top/tracks?limit=8&time_range=short_term');
      if (status !== 200 || !data) return sendJSON(res, { items: [] });
      return sendJSON(res, {
        items: (data.items || []).map((t) => ({
          name: t.name,
          artist: t.artists.map((a) => a.name).join(', '),
          pop: t.popularity,
        })),
      });
    }

    if (p === '/api/status') {
      return sendJSON(res, {
        spotify: CFG.spotify_client_id ? (await loadTokens() ? 'linked' : 'needs_login') : 'unconfigured',
        github_user: CFG.github_user,
        claude_bin: !!claudeBin(),
        node: process.version,
        uptime: process.uptime(),
        host: os.hostname(),
      });
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404');
  } catch (e) {
    sendJSON(res, { error: String((e && e.message) || e) }, 500);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  // warm the slow scans so the first look at DEV / AI isn't empty
  // warm the slow scans a moment later, so the first page load is served first
  setTimeout(() => { services.status(CFG).catch(() => {}); }, 2000);
  setTimeout(() => { repos.status(CFG).catch(() => {}); ports.list().catch(() => {}); claude.limits().catch(() => {}); }, 4000);
  const bar = '-'.repeat(52);
  const line = (s) => console.log('|  ' + s.padEnd(49) + '|');
  console.log('\n+' + bar + '+');
  line('LIFE DASHBOARD  ::  online');
  line(`http://127.0.0.1:${PORT}`);
  line(`spotify: ${CFG.spotify_client_id ? 'configured' : 'not configured (optional, docs/setup.md)'}`);
  line(`secrets: ${fs.existsSync(ENV_FILE) ? '.env loaded' : 'no .env yet - run: npm run setup'}`);
  if (movedSecrets.length) line(`moved to .env: ${movedSecrets.join(', ')}`);
  console.log('+' + bar + '+\n');
});
