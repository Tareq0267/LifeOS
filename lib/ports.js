'use strict';
/* what's listening on this machine — dev servers first.
   Windows: netstat + tasklist + PowerShell. macOS / Linux: lsof (or ss) + ps. */

const { run, cached } = require('./util');

const DEV_IMAGES = /^(node|bun|deno|python\d*|pythonw|py|java|javaw|php|php-cgi|ruby|go|dotnet|uvicorn|gunicorn|flask|postgres|mysqld|mongod|redis-server|nginx|httpd|caddy|hugo|jupyter.*|ollama.*|lm studio|ngrok|cloudflared|vite|esbuild|air|rails|streamlit)(\.exe)?$/i;
const SYSTEM_IMAGES = /^(system|svchost\.exe|lsass\.exe|wininit\.exe|services\.exe|spoolsv\.exe|smss\.exe|csrss\.exe|searchindexer\.exe|idle|registry|launchd|systemd.*|sshd|cupsd|mdnsresponder|rapportd|controlce.*|sharingd|avahi-daemon|dnsmasq|chronyd|rpcbind|containerd|dockerd)$/i;
const WIN = process.platform === 'win32';

const cmdlines = new Map();   // pid:image -> command line

async function describe(pids) {
  const want = pids.filter((p) => !cmdlines.has(p.key));
  if (!want.length) return;
  if (!WIN) {
    const r = await run('ps', ['-o', 'pid=,args=', '-p', want.map((p) => p.pid).join(',')], { timeout: 6000 });
    const byPid = new Map();
    for (const line of r.stdout.split('\n')) { const m = line.match(/^\s*(\d+)\s+(.*)$/); if (m) byPid.set(+m[1], m[2].trim()); }
    for (const p of want) cmdlines.set(p.key, byPid.get(p.pid) || '');
    return;
  }
  const filter = want.map((p) => `ProcessId=${p.pid}`).join(' OR ');
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `Get-CimInstance Win32_Process -Filter "${filter}" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress`], { timeout: 8000 });
  let rows = [];
  try { rows = JSON.parse(r.stdout || '[]'); if (!Array.isArray(rows)) rows = [rows]; } catch {}
  for (const p of want) {
    const row = rows.find((x) => x.ProcessId === p.pid);
    cmdlines.set(p.key, row && row.CommandLine ? row.CommandLine : '');
  }
}

/** "node C:\\x\\node_modules\\vite\\bin\\vite.js" → "vite", "python -m http.server" → "http.server" */
function label(cmd, image) {
  if (!cmd) return '';
  const toks = cmd.match(/"[^"]*"|\S+/g) || [];
  const clean = toks.map((t) => t.replace(/^"|"$/g, ''));
  const nm = clean.find((t) => /node_modules[\\/](\.bin[\\/])?([^\\/]+)/.test(t));
  if (nm) return nm.match(/node_modules[\\/](?:\.bin[\\/])?(@[^\\/]+[\\/][^\\/]+|[^\\/]+)/)[1];
  const mi = clean.indexOf('-m');
  if (mi >= 0 && clean[mi + 1]) return clean[mi + 1];
  const script = clean.slice(1).find((t) => /\.(m?js|ts|py|rb|php)$/i.test(t));
  if (script) return script.split(/[\\/]/).slice(-2).join('/');
  return clean.slice(1, 3).join(' ').slice(0, 40) || image;
}

/** [{ port, pid, host, image }] for every listening TCP socket */
async function listenersWin() {
  const [ns, tl] = await Promise.all([
    run('netstat', ['-ano'], { timeout: 8000 }),
    run('tasklist', ['/fo', 'csv', '/nh'], { timeout: 8000 }),
  ]);
  const names = new Map();
  for (const line of tl.stdout.split('\n')) {
    const m = line.match(/^"([^"]+)","(\d+)"/);
    if (m) names.set(+m[2], m[1]);
  }
  const out = [];
  for (const line of ns.stdout.split('\n')) {
    const m = line.trim().match(/^TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s+(\d+)/i);
    if (m) out.push({ host: m[1], port: +m[2], pid: +m[3], image: names.get(+m[3]) || '?' });
  }
  return out;
}

/** lsof: "node  1234 you  20u IPv4 0x… 0t0 TCP 127.0.0.1:5173 (LISTEN)" */
function parseLsof(text) {
  const out = [];
  for (const line of text.split('\n').slice(1)) {
    const c = line.trim().split(/\s+/);
    if (c.length < 9 || c[c.length - 1] !== '(LISTEN)') continue;
    const name = c[c.length - 2], i = name.lastIndexOf(':');
    if (i < 0) continue;
    out.push({ host: name.slice(0, i), port: +name.slice(i + 1), pid: +c[1], image: c[0].replace(/\\x20/g, ' ') });
  }
  return out;
}
/** ss -ltnpH: "LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=1234,fd=20))" */
function parseSs(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const c = line.trim().split(/\s+/);
    if (c[0] !== 'LISTEN' || c.length < 5) continue;
    const local = c[3], i = local.lastIndexOf(':');
    const users = line.match(/\("([^"]+)",pid=(\d+)/);
    out.push({ host: local.slice(0, i), port: +local.slice(i + 1), pid: users ? +users[2] : 0, image: users ? users[1] : '?' });
  }
  return out;
}
async function listenersPosix() {
  const l = await run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'], { timeout: 8000 });
  if (l.code === 0 || l.stdout.trim()) return parseLsof(l.stdout);
  const s = await run('ss', ['-ltnpH'], { timeout: 8000 });       // Linux without lsof
  return parseSs(s.stdout);
}

const list = cached(4000, async () => {
  const found = await (WIN ? listenersWin() : listenersPosix());
  const seen = new Map();
  for (const f of found) {
    if (!f.port) continue;
    const key = `${f.port}:${f.pid}`;
    const e = seen.get(key) || { port: f.port, pid: f.pid, image: f.image, hosts: [] };
    e.hosts.push(f.host.replace(/^\[|\]$/g, ''));
    seen.set(key, e);
  }
  const rows = [...seen.values()].map((e) => {
    const image = e.image || '?';
    const local = e.hosts.every((h) => h === '127.0.0.1' || h === '::1' || h === 'localhost');
    return {
      port: e.port, pid: e.pid, image: image.replace(/\.exe$/i, ''), local,
      self: e.pid === process.pid,
      dev: e.pid === process.pid || DEV_IMAGES.test(image),
      system: e.pid <= (WIN ? 4 : 1) || SYSTEM_IMAGES.test(image),
      key: `${e.pid}:${image}`,
    };
  });
  const dev = rows.filter((r) => r.dev);
  await describe(dev);
  for (const r of rows) r.what = r.self ? 'LIFE.OS dashboard' : label(cmdlines.get(r.key), r.image);
  rows.sort((a, b) => b.dev - a.dev || a.port - b.port);
  return { ports: rows.map(({ key, ...r }) => r), at: Date.now() };
});

async function kill(pid) {
  const cur = await list(true);
  const row = cur.ports.find((p) => p.pid === pid);
  if (!row) return { ok: false, error: 'not a listening process' };
  if (row.self) return { ok: false, error: "that's the dashboard itself" };
  if (row.system) return { ok: false, error: 'refusing to kill a system process' };
  if (!WIN) {
    try { process.kill(pid, 'SIGTERM'); return { ok: true, error: null }; }
    catch (e) { return { ok: false, error: e.code === 'EPERM' ? 'not allowed — that process belongs to another user' : e.message }; }
  }
  const r = await run('taskkill', ['/PID', String(pid), '/T', '/F'], { timeout: 8000 });
  return { ok: r.code === 0, error: r.code === 0 ? null : (r.stderr || r.stdout).trim() };
}

module.exports = { list, kill, parseLsof, parseSs };
