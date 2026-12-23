'use strict';
/* Secrets and anything personal live in .env, never in config.json.
   config.json only keeps shareable settings (feeds, clocks, commands, port).
   - load():    read .env into process.env (real environment variables win)
   - migrate(): move anything personal still sitting in config.json into .env, once
   - apply():   put the .env values onto the in-memory config the rest of the app reads
   - set*():    write changes made from the UI back to .env */

const fs = require('fs');
const os = require('os');

/** "~/code" → your home folder + /code */
const untilde = (p) => p.replace(/^~(?=$|[\\/])/, os.homedir());

// single values: config key → env var
const SECRETS = {
  spotify_client_id: 'SPOTIFY_CLIENT_ID',
  github_token: 'GITHUB_TOKEN',
  wakatime_api_key: 'WAKATIME_API_KEY',
  github_user: 'GITHUB_USER',
  claude_bin: 'CLAUDE_BIN',
  weather_city: 'WEATHER_CITY',
  eink_flash: 'EINK_FLASH',
};
// folder lists, ';'-separated: REPO_ROOTS=C:/a;C:/b
const PATH_LISTS = { repo_roots: 'REPO_ROOTS', repos: 'REPOS' };
// named links, numbered: CALENDAR_1_NAME / CALENDAR_1_URL, SITE_1_NAME / SITE_1_URL, …
const PAIR_LISTS = { calendars: 'CALENDAR', sites: 'SITE' };
const PERSONAL = [...Object.keys(SECRETS), ...Object.keys(PATH_LISTS), ...Object.keys(PAIR_LISTS)];

function parse(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2];
    if (v.startsWith('"')) v = v.slice(1, v.lastIndexOf('"') > 0 ? v.lastIndexOf('"') : undefined).replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    else if (v.startsWith("'")) v = v.slice(1, v.lastIndexOf("'") > 0 ? v.lastIndexOf("'") : undefined);
    else v = v.replace(/\s+#.*$/, '').trim();
    out[m[1]] = v;
  }
  return out;
}

const quote = (v) => /^[A-Za-z0-9_./:@-]*$/.test(v) ? v : `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

function read(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
}

function load(file) {
  const vars = parse(read(file));
  for (const [k, v] of Object.entries(vars)) if (process.env[k] === undefined) process.env[k] = v;
  return vars;
}

/** set / replace keys in .env, keeping comments and order; null removes a key */
function setKeys(file, updates) {
  const lines = read(file).split(/\r?\n/);
  const done = new Set();
  const kept = [];
  for (const line of lines) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (m && m[1] in updates) {
      done.add(m[1]);
      if (updates[m[1]] !== null) kept.push(`${m[1]}=${quote(updates[m[1]])}`);
      continue;
    }
    kept.push(line);
  }
  while (kept.length && kept[kept.length - 1] === '') kept.pop();
  for (const [k, v] of Object.entries(updates)) if (!done.has(k) && v !== null) kept.push(`${k}=${quote(v)}`);
  fs.writeFileSync(file, kept.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
  for (const [k, v] of Object.entries(updates)) { if (v === null) delete process.env[k]; else process.env[k] = v; }
}

/* ── numbered NAME/URL lists ── */
const pairRe = (prefix) => new RegExp(`^${prefix}_(\\d+)_(URL|NAME)$`);

function pairUpdates(file, prefix, items, defaultName) {
  const re = pairRe(prefix);
  const updates = Object.fromEntries(Object.keys(parse(read(file))).filter((k) => re.test(k)).map((k) => [k, null]));
  items.forEach((c, i) => { updates[`${prefix}_${i + 1}_NAME`] = c.name || defaultName; updates[`${prefix}_${i + 1}_URL`] = c.url; });
  return updates;
}
function pairsFromEnv(prefix, defaultName) {
  const re = pairRe(prefix);
  const byIdx = {};
  for (const [k, v] of Object.entries(process.env)) {
    const m = k.match(re);
    if (m) (byIdx[m[1]] = byIdx[m[1]] || {})[m[2].toLowerCase()] = v;
  }
  return Object.keys(byIdx).sort((a, b) => a - b).map((i) => byIdx[i]).filter((c) => c.url)
    .map((c) => ({ name: c.name || defaultName, url: c.url }));
}
const defaultNameOf = (key) => (key === 'calendars' ? 'CAL' : '');

/** write a NAME/URL list (calendars, sites) to .env */
function setList(file, key, items) {
  setKeys(file, pairUpdates(file, PAIR_LISTS[key], items, defaultNameOf(key)));
}
const setCalendars = (file, items) => setList(file, 'calendars', items);

/** move anything personal out of config.json into .env. returns the keys that moved */
function migrate(cfg, configFile, envFile) {
  const moved = [];
  let updates = {};
  const onDisk = JSON.parse(read(configFile) || '{}');

  for (const [key, envName] of Object.entries(SECRETS)) {
    if (!(key in cfg)) continue;
    if (cfg[key] && !process.env[envName]) { updates[envName] = cfg[key]; moved.push(key); }
    delete cfg[key];
  }
  for (const [key, envName] of Object.entries(PATH_LISTS)) {
    if (!(key in cfg)) continue;
    if (Array.isArray(cfg[key]) && cfg[key].length && !process.env[envName]) { updates[envName] = cfg[key].join(';'); moved.push(key); }
    delete cfg[key];
  }
  for (const [key, prefix] of Object.entries(PAIR_LISTS)) {
    if (!(key in cfg)) continue;
    if (Array.isArray(cfg[key]) && cfg[key].length && !pairsFromEnv(prefix, '').length) {
      updates = { ...updates, ...pairUpdates(envFile, prefix, cfg[key], defaultNameOf(key)) };
      moved.push(key);
    }
    delete cfg[key];
  }

  if (Object.keys(updates).length) setKeys(envFile, updates);
  if (PERSONAL.some((k) => k in onDisk)) fs.writeFileSync(configFile, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  return moved;
}

/** .env values onto the live config object */
function apply(cfg) {
  for (const [key, envName] of Object.entries(SECRETS)) cfg[key] = process.env[envName] || '';
  for (const [key, envName] of Object.entries(PATH_LISTS)) cfg[key] = (process.env[envName] || '').split(';').map((s) => untilde(s.trim())).filter(Boolean);
  for (const [key, prefix] of Object.entries(PAIR_LISTS)) cfg[key] = pairsFromEnv(prefix, defaultNameOf(key));
  return cfg;
}

/** what may be written to config.json: nothing personal */
function publicPart(cfg) {
  const out = { ...cfg };
  for (const key of PERSONAL) delete out[key];
  return out;
}

module.exports = { SECRETS, PATH_LISTS, PAIR_LISTS, parse, load, setKeys, setList, setCalendars, migrate, apply, publicPart };
