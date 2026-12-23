'use strict';
/* git status across every project you work in.
   Discovery: directories Claude has worked in + config.repos + one level under config.repo_roots. */

const { run, cached, pmap, fs, path, dayKey } = require('./util');
const claude = require('./claude');

const git = (cwd, args, timeout = 8000) => run('git', ['-C', cwd, ...args], { timeout });

let identity = null;
async function me() {
  if (identity) return identity;
  const [e, n] = await Promise.all([run('git', ['config', '--global', 'user.email']), run('git', ['config', '--global', 'user.name'])]);
  identity = { email: e.stdout.trim().toLowerCase(), name: n.stdout.trim().toLowerCase() };
  return identity;
}

let CFG = {};
const discover = cached(5 * 60000, async () => {
  const cfg = CFG;
  const cands = new Set();
  for (const d of await claude.knownDirs()) cands.add(d);
  for (const d of cfg.repos || []) cands.add(d);
  for (const root of cfg.repo_roots || []) {
    try {
      for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isDirectory()) cands.add(path.join(root, e.name));
    } catch {}
  }
  const roots = new Map();
  await pmap([...cands].filter((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }), 6, async (d) => {
    const r = await git(d, ['rev-parse', '--show-toplevel'], 4000);
    if (r.code !== 0) return;
    const top = path.resolve(r.stdout.trim());
    if (top.toLowerCase() === path.resolve(require('os').homedir()).toLowerCase()) return;  // a dotfiles repo in ~ isn't a project
    roots.set(top.toLowerCase(), top);
  });
  return [...roots.values()];
});

async function inspect(dir, who) {
  const [st, log] = await Promise.all([
    git(dir, ['status', '--porcelain=v2', '--branch']),
    git(dir, ['log', '--all', '--no-merges', '--since=8.days', '--format=%h%x1f%s%x1f%ct%x1f%ae%x1f%an%x1f%D']),
  ]);
  const r = { path: dir, name: path.basename(dir), branch: '?', ahead: 0, behind: 0, upstream: false, staged: 0, changed: 0, untracked: 0, conflicts: 0 };
  for (const line of st.stdout.split('\n')) {
    if (line.startsWith('# branch.head ')) r.branch = line.slice(14);
    else if (line.startsWith('# branch.upstream ')) r.upstream = true;
    else if (line.startsWith('# branch.ab ')) { const m = line.match(/\+(\d+) -(\d+)/); if (m) { r.ahead = +m[1]; r.behind = +m[2]; } }
    else if (line.startsWith('1 ') || line.startsWith('2 ')) {
      const xy = line.slice(2, 4);
      if (xy[0] !== '.') r.staged++;
      if (xy[1] !== '.') r.changed++;
    }
    else if (line.startsWith('u ')) r.conflicts++;
    else if (line.startsWith('? ')) r.untracked++;
  }
  r.dirty = r.staged + r.changed + r.untracked + r.conflicts;

  const commits = [];
  for (const line of log.stdout.split('\n')) {
    if (!line) continue;
    const [hash, subject, ct, email, name] = line.split('\x1f');
    commits.push({ hash, subject, t: +ct * 1000, mine: email.toLowerCase() === who.email || name.toLowerCase() === who.name });
  }
  commits.sort((a, b) => b.t - a.t);
  const last = await git(dir, ['log', '-1', '--format=%h%x1f%s%x1f%ct']);
  const [h, s, c] = last.stdout.trim().split('\x1f');
  r.last = h ? { hash: h, subject: s, t: +c * 1000 } : null;
  r.recent = commits.filter((x) => x.mine).slice(0, 30);
  try { r.touched = Math.max(r.last ? r.last.t : 0, fs.statSync(path.join(dir, '.git', 'index')).mtimeMs); } catch { r.touched = r.last ? r.last.t : 0; }
  return r;
}

/** start of the last working day (Fri when today is Mon) */
function lastWorkday() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (d.getDay() === 1 ? 3 : d.getDay() === 0 ? 2 : 1));
  return d.getTime();
}

const status = cached(20000, async () => {
  const who = await me();
  const dirs = await discover(false);
  const repos = (await pmap(dirs, 4, (d) => inspect(d, who).catch(() => null))).filter(Boolean);
  repos.sort((a, b) => (b.dirty > 0) - (a.dirty > 0) || b.touched - a.touched);

  const since = lastWorkday();
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const standup = [];
  const perDay = {};
  for (const r of repos) {
    for (const c of r.recent) {
      if (c.t >= since) standup.push({ repo: r.name, subject: c.subject, t: c.t, today: c.t >= today0.getTime() });
      const k = dayKey(c.t); perDay[k] = (perDay[k] || 0) + 1;
    }
    delete r.recent;
  }
  standup.sort((a, b) => b.t - a.t);
  return { repos, standup: standup.slice(0, 40), commitsPerDay: perDay, since, who: who.name, at: Date.now() };
});

module.exports = {
  status: (cfg, force) => { CFG = cfg || {}; return status(force); },
  knownPaths: async () => { const r = await status(false); return r.repos.map((x) => x.path); },
};
