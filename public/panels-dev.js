/* LIFE.OS — developer panels: repos, PRs & CI, ports, system, status, commands, coding time */
'use strict';

/* ══ REPOS ══ */

const RP = { view: 'repos', scroll: 0, sel: null, dirtyOnly: false };

function drawRepos(s, r, foc) {
  const d = D.REPOS;
  s.box(r, 'REPOS', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, 'scanning git repos…', 'd', W); return; }

  // tabs
  let tx = x;
  const tab = (id, label) => {
    const on = RP.view === id;
    s.text(tx, y, ` ${label} `, on ? 'rev' : 'd');
    s.hit(tx, y, label.length + 2, 1, () => { RP.view = id; RP.scroll = 0; });
    tx += label.length + 3;
  };
  const dirty = d.repos.filter((x2) => x2.dirty).length;
  tab('repos', `REPOS ${d.repos.length}`);
  tab('standup', 'STANDUP');
  if (RP.view === 'repos') {
    const lbl = RP.dirtyOnly ? `[changed ${dirty}]` : `[all]`;
    button(s, x + W - lbl.length, y, lbl, () => { RP.dirtyOnly = !RP.dirtyOnly; RP.scroll = 0; }, RP.dirtyOnly ? 'w' : 'd');
  }
  y += 2;

  if (RP.view === 'standup') {
    const since = new Date(d.since).toLocaleDateString(undefined, { weekday: 'long' }).toLowerCase();
    s.trunc(x, y, `what you did since ${since}`, 'd', W);
    y += 2;
    if (!d.standup.length) { s.text(x, y, 'no commits yet — go ship something', 'dd', W); return; }
    const bottom = r.y + r.h - 1;
    const { start, count } = scrollList(s, r, y, bottom - y, d.standup.length, 1, RP, 'scroll');
    let lastDay = '';
    let row = y;
    for (let i = start; i < d.standup.length && row < bottom; i++) {
      const c = d.standup[i];
      const day = c.today ? 'TODAY' : new Date(c.t).toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase();
      if (day !== lastDay) { if (row + 1 >= bottom) break; s.text(x, row, day, 'a2'); row++; lastDay = day; }
      s.text(x, row, hhmm(c.t), 'dd', 5);
      const rw = Math.min(16, Math.floor(W * 0.25));
      s.trunc(x + 6, row, c.repo, 'd', rw);
      s.trunc(x + 7 + rw, row, c.subject, '', W - 7 - rw);
      row++;
    }
    return;
  }

  const list = RP.dirtyOnly ? d.repos.filter((x2) => x2.dirty) : d.repos;
  const bottom = r.y + r.h - 1;
  const selRepo = list.find((x2) => x2.path === RP.sel);
  const listBottom = selRepo ? bottom - 2 : bottom;
  const { start } = scrollList(s, r, y, listBottom - y, list.length, 1, RP, 'scroll');
  const nameW = Math.min(22, Math.floor(W * 0.3));
  const brW = Math.min(12, Math.floor(W * 0.16));
  for (let i = start, row = y; i < list.length && row < listBottom; i++, row++) {
    const p = list[i];
    const sel = p.path === RP.sel;
    const mark = p.conflicts ? '!' : p.dirty ? '●' : '○';
    s.text(x, row, mark, p.conflicts ? 'e' : p.dirty ? 'w' : 'dd', 1);
    s.trunc(x + 2, row, p.name, sel ? 'rev' : p.dirty ? 'b' : '', nameW);
    s.trunc(x + 3 + nameW, row, p.branch, 'a2', brW);
    // change counters
    let cx = x + 4 + nameW + brW;
    const counter = (txt, cls) => { if (txt) { s.text(cx, row, txt, cls); cx += txt.length + 1; } };
    counter(p.staged + p.changed ? `~${p.staged + p.changed}` : '', 'w');
    counter(p.untracked ? `?${p.untracked}` : '', 'd');
    counter(p.ahead ? `↑${p.ahead}` : '', 'a');
    counter(p.behind ? `↓${p.behind}` : '', 'e');
    const age = p.last ? ago(p.last.t) : '';
    const subX = Math.max(cx + 1, x + 4 + nameW + brW + 10);
    if (p.last) s.trunc(subX, row, p.last.subject, 'd', x + W - subX - age.length - 1);
    s.text(x + W - age.length, row, age, 'dd', age.length);
    s.hit(x, row, W, 1, () => { RP.sel = sel ? null : p.path; });
  }

  if (selRepo) {
    const p = selRepo;
    s.text(x, bottom - 2, '─'.repeat(W), 'dd', W);
    let bx = x;
    bx += button(s, bx, bottom - 1, '[open in code]', () => openIn(p.path), 'a') + 1;
    bx += button(s, bx, bottom - 1, '[folder]', () => openIn(p.path, 'explorer'), 'a') + 1;
    bx += button(s, bx, bottom - 1, '[terminal]', () => openIn(p.path, 'terminal'), 'a') + 1;
    s.trunc(bx + 1, bottom - 1, p.path, 'dd', x + W - bx - 1);
  }
}

panel('REPOS', {
  title: 'REPOS', blurb: 'git status of every project + a standup of your commits', w: 1.4,
  src: '/api/repos', every: 30000, draw: drawRepos,
  wheel(steps) { RP.scroll = Math.max(0, RP.scroll + steps); },
  key(k) {
    if (k === 'j' || k === 'ArrowDown') { RP.scroll++; return true; }
    if (k === 'k' || k === 'ArrowUp') { RP.scroll = Math.max(0, RP.scroll - 1); return true; }
    if (k === 's') { RP.view = RP.view === 'repos' ? 'standup' : 'repos'; return true; }
  },
});

/* ══ PULL REQUESTS & CI ══ */

const PR = { scroll: 0 };

function askToken() {
  askField({
    label: 'GITHUB TOKEN', secret: true,
    help: ['github.com → settings → developer settings → personal access tokens',
      '→ fine-grained → read-only access to your repos (pull requests, actions, metadata).',
      'stored in config.json on this machine only.'],
    submit: (v) => post('/api/config', { op: 'set', key: 'github_token', value: v }).then((r) => {
      say(r.ok ? 'token saved ✓' : r.error); loadPanel('PRS', true);
    }),
  });
}

function ciGlyph(run) {
  if (!run) return ['·', 'dd', 'no workflows'];
  if (run.status !== 'completed') return [spin(), 'w', run.status.replace('_', ' ')];
  if (run.conclusion === 'success') return ['✓', 'a', 'passed'];
  if (run.conclusion === 'failure' || run.conclusion === 'timed_out') return ['✗', 'e', run.conclusion.replace('_', ' ')];
  if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') return ['-', 'd', run.conclusion];
  return ['?', 'w', run.conclusion || '?'];
}

function drawPRs(s, r, foc) {
  const d = D.PRS;
  s.box(r, 'PULL REQUESTS & CI', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  const bottom = r.y + r.h - 1;
  if (!d) { s.text(x, y + 1, 'asking github…', 'd', W); return; }
  if (d.error) {
    s.trunc(x, y + 1, 'github: ' + d.error, 'e', W);
    if (!d.authed) button(s, x, y + 3, '[add github token]', askToken);
    return;
  }

  const lines = [];   // [text, cls, onClick, right, rightCls, glyph, glyphCls]
  const head = (t) => lines.push({ head: t });
  head('CI · LATEST RUN PER REPO');
  for (const c of d.ci) {
    const [g, gc, word] = ciGlyph(c.run);
    lines.push({ glyph: g, gcls: gc, text: c.repo, sub: c.run ? `${c.run.name} · ${c.run.branch}` : word, right: c.run ? ago(c.run.at) : ago(c.pushed), click: () => openUrl(c.url), cls: c.run && c.run.conclusion === 'failure' ? 'e' : '' });
  }
  head(`YOUR OPEN PRS · ${d.mine.length}`);
  if (!d.mine.length) lines.push({ text: 'none open', cls: 'dd' });
  for (const p of d.mine) lines.push({ glyph: p.draft ? '◌' : '⇡', gcls: p.draft ? 'dd' : 'a2', text: `#${p.number} ${p.title}`, sub: p.repo, right: ago(p.updated), click: () => openUrl(p.url) });
  if (d.reviews) {
    head(`REVIEW REQUESTED · ${d.reviews.length}`);
    if (!d.reviews.length) lines.push({ text: 'inbox zero', cls: 'dd' });
    for (const p of d.reviews) lines.push({ glyph: '◆', gcls: 'w', text: `#${p.number} ${p.title}`, sub: `${p.repo} · ${p.author}`, right: ago(p.updated), click: () => openUrl(p.url) });
  }
  if (d.assigned && d.assigned.length) {
    head(`ASSIGNED ISSUES · ${d.assigned.length}`);
    for (const p of d.assigned) lines.push({ glyph: '○', gcls: 'd', text: `#${p.number} ${p.title}`, sub: p.repo, right: ago(p.updated), click: () => openUrl(p.url) });
  }

  const footer = !d.authed ? 1 : 0;
  const { start } = scrollList(s, r, y, bottom - y - footer, lines.length, 1, PR, 'scroll');
  for (let i = start, row = y; i < lines.length && row < bottom - footer; i++, row++) {
    const l = lines[i];
    if (l.head) {
      if (i > start) { row++; if (row >= bottom - footer) break; }
      s.text(x, row, l.head, 'd', W);
      continue;
    }
    if (l.glyph) s.text(x, row, l.glyph, l.gcls, 1);
    const rightW = l.right ? l.right.length : 0;
    const tw = s.trunc(x + 2, row, l.text, l.cls || 'b', Math.floor((W - 3 - rightW) * (l.sub ? 0.62 : 1)));
    if (l.sub) s.trunc(x + 3 + tw, row, l.sub, 'dd', W - 4 - tw - rightW);
    if (l.right) s.text(x + W - rightW, row, l.right, 'dd', rightW);
    if (l.click) s.hit(x, row, W, 1, l.click);
  }
  if (!d.authed) {
    s.trunc(x, bottom - 1, 'public only · reviews & private repos need a token', 'dd', W - 12);
    button(s, x + W - 11, bottom - 1, '[add token]', askToken, 'a');
  }
  if (d.stale) s.trunc(x + W - 20, r.y, ` stale: ${d.stale} `, 'w', 20);
}

panel('PRS', {
  title: 'PULL REQUESTS & CI', blurb: 'github actions status, your PRs, review requests', w: 1.2,
  src: '/api/pulls', every: 120000, draw: drawPRs,
  wheel(steps) { PR.scroll = Math.max(0, PR.scroll + steps); },
});

/* ══ PORTS ══ */

const PT = { all: false, scroll: 0, confirm: null, confirmAt: 0 };

function killPort(p) {
  if (PT.confirm !== p.pid || Date.now() - PT.confirmAt > 4000) { PT.confirm = p.pid; PT.confirmAt = Date.now(); say(`click [sure?] to stop ${p.image} on :${p.port}`); return; }
  PT.confirm = null;
  post('/api/ports/kill', { pid: p.pid }).then((r) => { say(r.ok ? `stopped ${p.image} (pid ${p.pid})` : 'kill failed: ' + r.error); loadPanel('PORTS', true); });
}

function drawPorts(s, r, foc) {
  const d = D.PORTS;
  s.box(r, 'PORTS', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, 'reading netstat…', 'd', W); return; }
  const dev = d.ports.filter((p) => p.dev);
  const list = PT.all ? d.ports : dev;
  s.text(x, y, `${dev.length} dev server${dev.length === 1 ? '' : 's'}`, dev.length ? 'b' : 'd');
  s.text(x + 16, y, `${d.ports.length} listening`, 'dd');
  const lbl = PT.all ? '[dev only]' : '[show all]';
  button(s, x + W - lbl.length, y, lbl, () => { PT.all = !PT.all; PT.scroll = 0; }, 'd');
  y += 2;

  if (!list.length) {
    s.text(x, y, 'nothing running', 'd', W);
    s.text(x, y + 2, 'start a dev server (npm run dev, python -m', 'dd', W);
    s.text(x, y + 3, 'http.server, …) and it appears here.', 'dd', W);
    return;
  }
  const bottom = r.y + r.h - 1;
  const { start } = scrollList(s, r, y, bottom - y, list.length, 1, PT, 'scroll');
  for (let i = start, row = y; i < list.length && row < bottom; i++, row++) {
    const p = list[i];
    s.text(x, row, (':' + p.port).padEnd(7), p.self ? 'a' : p.dev ? 'b' : 'd', 7);
    s.trunc(x + 7, row, p.image, p.dev ? 'a2' : 'dd', 12);
    const actions = [];
    if (p.dev || p.port < 49152) actions.push(['[open]', () => openUrl(`http://localhost:${p.port}`), 'a']);
    if (!p.self && !p.system) {
      const sure = PT.confirm === p.pid && Date.now() - PT.confirmAt < 4000;
      actions.push([sure ? '[sure?]' : '[kill]', () => killPort(p), sure ? 'e' : 'd']);
    }
    const ax = buttonsRight(s, x + W, row, actions);
    s.trunc(x + 20, row, p.what || (p.local ? 'local only' : ''), 'd', ax - (x + 20) - 1);
  }
}

panel('PORTS', {
  title: 'PORTS', blurb: 'dev servers listening on this machine — open or kill',
  src: '/api/ports', every: 6000, draw: drawPorts,
  wheel(steps) { PT.scroll = Math.max(0, PT.scroll + steps); },
});

/* ══ SYSTEM ══ */

function drawSystem(s, r, foc) {
  const d = D.SYSTEM;
  s.box(r, 'SYSTEM', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, 'sampling…', 'd', W); return; }
  const bottom = r.y + r.h - 1;
  const last = (a) => (a && a.length ? a[a.length - 1] : 0);
  const labelW = 5, valW = 14;
  const bw = W - labelW - valW - 1;

  const meter = (label, pct, value, hist, cls) => {
    if (y >= bottom) return;
    s.text(x, y, label, 'd', labelW);
    bar(s, x + labelW, y, bw, pct / 100, cls || levelCls(pct));
    s.text(x + W - valW, y, value.padStart(valW), 'b', valW);
    y++;
    if (hist && hist.length > 1 && y < bottom && r.h > 16) {
      histline(s, x + labelW, y, bw, hist, 'h2');
      y++;
    }
    y++;
  };

  meter('CPU', last(d.hist.cpu), `${last(d.hist.cpu)}%`, d.hist.cpu);
  if (d.cores.length && y < bottom && W > 30) {
    const cores = d.cores.map((c) => SPARK[clamp(Math.round(c / 100 * 8), 0, 8)]).join('');
    s.trunc(x + labelW, y - 1, cores, 'h3', bw);
  }
  meter('RAM', last(d.hist.mem), `${bytes(d.memUsed)}/${bytes(d.memTotal)}`, d.hist.mem);
  if (d.gpu) meter('GPU', d.gpu.util, `${d.gpu.util}% ${d.gpu.temp}°C`, d.hist.gpu);
  if (y < bottom) {
    s.text(x, y, 'NET', 'd', labelW);
    const rx = last(d.hist.rx), tx = last(d.hist.tx);
    s.text(x + labelW, y, `↓ ${bytes(rx)}/s`, 'a', 12);
    s.text(x + labelW + 13, y, `↑ ${bytes(tx)}/s`, 'a2', 12);
    y++;
    if (d.hist.rx.length > 1 && y < bottom && r.h > 16) { histline(s, x + labelW, y, bw, d.hist.rx, 'h2'); y++; }
    y++;
  }
  for (const disk of d.disks) {
    if (y >= bottom) break;
    const used = disk.size ? (1 - disk.free / disk.size) * 100 : 0;
    s.text(x, y, disk.id, 'd', labelW);
    bar(s, x + labelW, y, bw, used / 100, levelCls(used));
    s.text(x + W - valW, y, `${bytes(disk.free)} free`.padStart(valW), used >= 90 ? 'e' : 'b', valW);
    y++;
  }
  if (d.disks.length) y++;
  if (d.top.length && y + 2 < bottom) {
    s.text(x, y, 'TOP MEMORY', 'd', W);
    y++;
    const max = d.top[0].mem;
    for (const p of d.top) {
      if (y >= bottom) break;
      s.trunc(x, y, p.name + (p.n > 1 ? ` ×${p.n}` : ''), '', 18);
      bar(s, x + 19, y, Math.max(4, W - 27), p.mem / max, 'h2');
      s.text(x + W - 7, y, bytes(p.mem).padStart(7), 'd', 7);
      y++;
    }
  }
  if (r.h > 6) s.trunc(r.x + r.w - 22, r.y + r.h - 1, ` up ${dur(d.uptime * 1000)} `, 'dd', 18);
}

panel('SYSTEM', {
  title: 'SYSTEM', blurb: 'cpu, ram, gpu, network, disks, top processes',
  src: '/api/system', every: 2000, draw: drawSystem,
});

/* ══ STATUS: service status pages + your sites ══ */

function addSite() {
  askField({
    label: 'SITE URL', help: ['a site you run, e.g. https://myapp.vercel.app', 'checked every minute; shows response time + history.'],
    submit: (v) => post('/api/config', { op: 'add', list: 'sites', item: { url: v } }).then((r) => { say(r.ok ? 'site added ✓' : r.error); loadPanel('SERVICES', true); }),
  });
}

function drawServices(s, r, foc) {
  const d = D.SERVICES;
  s.box(r, 'STATUS', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, `${spin()} checking status pages + your sites…`, 'd', W); return; }
  const bottom = r.y + r.h - 1;
  const IND = { none: ['●', 'a'], minor: ['●', 'w'], major: ['●', 'e'], critical: ['●', 'e'], maintenance: ['◐', 'a2'], unknown: ['○', 'dd'] };

  // headline: only counts the services that have actually answered
  const known = d.pages.filter((p) => p.at);
  const bad = known.filter((p) => p.indicator !== 'none').length;
  const headline = !known.length ? 'checking services…' : bad ? `${bad} service${bad > 1 ? 's' : ''} degraded` : 'all systems operational';
  s.text(x, y, headline, !known.length ? 'd' : bad ? 'w' : 'a', W);
  if (d.checking) s.text(x + headline.length + 1, y, spin(), 'dd');
  y++;

  // one line of chips; a hollow dot means "still checking"
  let cx = x;
  for (const p of d.pages) {
    const fresh = !!p.at;
    const [g, c] = fresh ? (IND[p.indicator] || IND.unknown) : ['◌', 'dd'];
    const w = p.name.length + 3;
    if (cx + w > x + W) { y++; cx = x; }
    s.text(cx, y, g, c, 1);
    s.text(cx + 2, y, p.name, !fresh ? 'dd' : p.indicator === 'none' ? 'd' : 'b');
    s.hit(cx, y, w - 1, 1, () => { say(`${p.name}: ${p.at ? p.text : 'checking…'}${p.error ? ' (last check ' + p.error + ')' : ''}`); openUrl(p.url); });
    cx += w + 1;
  }
  y++;

  // details for anything not fine
  for (const p of d.pages.filter((q) => q.at && (q.indicator !== 'none' || q.error))) {
    if (y >= bottom - 3) break;
    const [, c] = IND[p.indicator] || IND.unknown;
    const inc = p.incidents[0];
    const tail = p.error ? `  (last check ${p.error})` : '';
    s.trunc(x + 2, y, `${p.name}: ${inc ? inc.name : p.text}${tail}`, c === 'dd' ? 'dd' : 'd', W - 2);
    s.hit(x, y, W, 1, () => openUrl(inc ? inc.url : p.url));
    y++;
  }
  y++;

  // your sites: status, name, response-time history, latest
  if (y >= bottom) return;
  const checked = d.sites.filter((q) => q.at);
  const down = checked.filter((q) => !q.ok).length;
  s.text(x, y, 'YOUR SITES', 'd');
  if (d.sites.length) {
    const tag = !checked.length ? 'checking…' : down ? `${down} down` : `all ${checked.length} up`;
    s.text(x + 11, y, tag, !checked.length ? 'dd' : down ? 'e' : 'a');
  }
  button(s, x + W - 6, y, '[+add]', addSite, 'a');
  y++;
  if (!d.sites.length && y < bottom) s.trunc(x, y, 'add a site to watch its uptime', 'dd', W);
  const nameW = Math.min(20, Math.max(10, Math.floor(W * 0.32)));
  d.sites.forEach((site, i) => {
    if (y >= bottom) return;
    const fresh = !!site.at;
    s.text(x, y, fresh ? '●' : '◌', !fresh ? 'dd' : site.ok ? 'a' : 'e', 1);
    s.trunc(x + 2, y, site.name, !fresh ? 'dd' : site.ok ? 'b' : 'e', nameW);
    const histX = x + 3 + nameW, histW = Math.max(0, W - nameW - 16);
    site.history.slice(-histW).forEach((e, k, arr) => {
      const off = histW - arr.length;
      s.put(histX + off + k, y, e.ok ? SPARK[clamp(Math.round(Math.min(e.ms, 3000) / 3000 * 7) + 1, 1, 8)] : '✗', e.ok ? (e.ms > 2000 ? 'w' : 'h3') : 'e');
    });
    const val = !fresh ? '…' : site.ok ? (site.ms >= 1000 ? (site.ms / 1000).toFixed(1) + 's' : site.ms + 'ms') : String(site.code || 'down');
    s.text(x + W - 12, y, val.padStart(7), !fresh ? 'dd' : site.ok ? (site.ms > 2000 ? 'w' : 'd') : 'e', 7);
    button(s, x + W - 3, y, '[x]', () => post('/api/config', { op: 'remove', list: 'sites', index: i }).then(() => loadPanel('SERVICES', true)), 'dd');
    s.hit(x, y, nameW + 2, 1, () => openUrl(site.url));
    y++;
  });
}

panel('SERVICES', {
  title: 'STATUS', blurb: 'is it down or is it me? claude, github, vercel, npm + your sites',
  // the server answers from a snapshot of the last checks, so polling often is cheap
  src: '/api/services', every: 8000, draw: drawServices,
});

/* ══ COMMANDS: your own readouts ══ */

function drawCommands(s, r, foc) {
  const d = D.COMMANDS;
  s.box(r, 'COMMANDS', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, 'running…', 'd', W); return; }
  const bottom = r.y + r.h - 1;
  if (!d.commands.length) {
    wrap('add shell commands to "commands" in config.json — each becomes a live readout here. numbers get a sparkline.', W)
      .forEach((l, i) => s.text(x, y + 1 + i, l, 'd', W));
    return;
  }
  for (const c of d.commands) {
    if (y + 1 >= bottom) break;
    s.text(x, y, c.name, 'a2', W);
    const age = c.at ? `${ago(c.at)} · every ${c.every}s` : 'pending';
    s.text(x + W - age.length, y, age, 'dd', age.length);
    s.hit(x, y, W, 1, () => { say(`running ${c.name}…`); loadPanel('COMMANDS', true); });
    y++;
    if (c.err && !c.out) { s.trunc(x + 2, y, c.err, 'e', W - 2); y += 2; continue; }
    if (c.value != null && c.history && c.history.length) {
      const val = `${c.value}${c.unit || ''}`;
      s.text(x + 2, y, val, 'b', 10);
      if (c.history.length > 1) histline(s, x + 12, y, Math.max(4, W - 12), c.history, 'h3');
      y++;
      const extra = (c.out || '').split('\n').filter((l) => l.trim() && !l.includes(String(c.value)));
      for (const l of extra.slice(0, 2)) { if (y >= bottom) break; s.trunc(x + 2, y, l.trim(), 'd', W - 2); y++; }
    } else {
      for (const l of (c.out || '').split('\n').slice(0, 4)) { if (y >= bottom) break; s.trunc(x + 2, y, l.trim(), '', W - 2); y++; }
    }
    y++;
  }
}

panel('COMMANDS', {
  title: 'COMMANDS', blurb: 'any shell command from config.json as a live readout',
  src: '/api/commands', every: 10000, draw: drawCommands,
});

/* ══ CODING TIME ══ */

function askWaka() {
  askField({
    label: 'WAKATIME TOKEN', secret: true,
    help: ['wakatime.com/oauth → copy your personal token (waka_tok_…).', 'needs the wakatime extension in your editor; without it this panel uses your claude activity.'],
    submit: (v) => post('/api/config', { op: 'set', key: 'wakatime_api_key', value: v }).then((r) => { say(r.ok ? 'key saved ✓' : r.error); loadPanel('TIME', true); }),
  });
}

function drawTime(s, r, foc) {
  const d = D.TIME;
  s.box(r, 'CODING TIME', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!d) { s.text(x, y + 1, 'adding up your week…', 'd', W); return; }
  const bottom = r.y + r.h - 1;
  const waka = d.wakatime && d.wakatime.configured && !d.wakatime.error ? d.wakatime : null;
  const days = waka ? waka.days : d.claude.days;
  const today = days[days.length - 1] || { mins: 0 };
  const week = days.reduce((n, x2) => n + x2.mins, 0);
  const hm = (m) => m >= 60 ? `${Math.floor(m / 60)}h${pad2(m % 60)}` : `${m}m`;

  // headline: today in big digits
  const big = today.mins >= 60 ? `${Math.floor(today.mins / 60)}:${pad2(today.mins % 60)}` : `0:${pad2(today.mins)}`;
  if (r.h > 16 && W >= bigWidth(big) + 18) {
    bigText(s, x, y, big, 'a');
    s.text(x + bigWidth(big) + 2, y, 'TODAY', 'd');
    s.text(x + bigWidth(big) + 2, y + 1, `week ${hm(week)}`, 'b');
    s.text(x + bigWidth(big) + 2, y + 2, waka ? 'via wakatime' : 'active w/ claude', 'dd');
    y += Math.max(3, bigRows()) + 1;
  } else {
    s.text(x, y, `TODAY ${hm(today.mins)}  ·  WEEK ${hm(week)}`, 'b', W);
    y += 2;
  }

  // 7 day bars with commit dots
  const chartH = Math.min(5, Math.max(2, Math.floor((bottom - y) / 3)));
  if (y + chartH + 1 < bottom) {
    const colW = Math.max(2, Math.floor(W / 7));
    const max = Math.max(...days.map((x2) => x2.mins), 30);
    days.forEach((dd, i) => {
      const cx = x + i * colW;
      const units = dd.mins / max * chartH * 8;
      for (let row = 0; row < chartH; row++) {
        const u = clamp(units - (chartH - 1 - row) * 8, 0, 8);
        if (u > 0) s.fill(cx, y + row, colW - 1, 1, SPARK[Math.round(u)], i === days.length - 1 ? 'a' : 'h3');
      }
      const commits = (d.commits || {})[dd.date] || 0;
      const lbl = new Date(dd.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' }).slice(0, colW - 1).toUpperCase();
      s.text(cx, y + chartH, lbl, i === days.length - 1 ? 'a' : 'dd', colW - 1);
      if (commits && colW > 3) s.text(cx, y + chartH + 1, `●${commits}`, 'a2', colW - 1);
      s.hit(cx, y, colW, chartH + 2, () => say(`${dd.date}: ${hm(dd.mins)}${commits ? ` · ${commits} commit${commits > 1 ? 's' : ''}` : ''}`));
    });
    y += chartH + 3;
  }

  const list = waka ? waka.projects : d.claude.projects;
  const cols = waka && W > 50 ? [['PROJECTS', waka.projects], ['LANGUAGES', waka.languages]] : [['PROJECTS', list]];
  const colW = Math.floor((W - (cols.length - 1) * 2) / cols.length);
  cols.forEach(([title, items], ci) => {
    const cx = x + ci * (colW + 2);
    let cy = y;
    if (cy >= bottom) return;
    s.text(cx, cy, title, 'd', colW);
    cy++;
    const max = Math.max(...items.map((p) => p.mins), 1);
    for (const p of items) {
      if (cy >= bottom - (waka ? 0 : 1)) break;
      const nw = Math.min(14, Math.floor(colW * 0.4));
      s.trunc(cx, cy, p.name, '', nw);
      bar(s, cx + nw + 1, cy, Math.max(3, colW - nw - 8), p.mins / max, 'h2');
      s.text(cx + colW - 6, cy, hm(p.mins).padStart(6), 'd', 6);
      cy++;
    }
  });
  if (!waka) {
    if (d.wakatime && d.wakatime.error) s.trunc(x, bottom - 1, 'wakatime: ' + d.wakatime.error, 'e', W);
    else { s.trunc(x, bottom - 1, 'editor time by language needs wakatime', 'dd', W - 12); button(s, x + W - 11, bottom - 1, '[add key]', askWaka, 'd'); }
  }
}

panel('TIME', {
  title: 'CODING TIME', blurb: 'hours per day and project (wakatime, or claude activity)',
  src: '/api/activity', every: 120000, draw: drawTime,
});
