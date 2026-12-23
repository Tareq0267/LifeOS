'use strict';
/* "is it down or is it me?" — public status pages plus your own sites.
   Checks run in the background and the endpoint answers instantly with whatever is
   known so far, so the panel fills in instead of sitting on a spinner. */

const DEFAULT_STATUS = [
  { name: 'Claude', url: 'https://status.claude.com' },
  { name: 'GitHub', url: 'https://www.githubstatus.com' },
  { name: 'Vercel', url: 'https://www.vercel-status.com' },
  { name: 'npm', url: 'https://status.npmjs.org' },
  { name: 'Cloudflare', url: 'https://www.cloudflarestatus.com' },
];

const pages = new Map();     // url -> { name, url, indicator, text, incidents[], checking, at }
const sites = new Map();     // url -> { name, url, ok, code, ms, history[], checking, at }
let running = false, lastRun = 0, order = { pages: [], sites: [] };

// generous timeouts: the server also parses transcripts and scans repos, which can
// stall its timers for a few seconds — a slow answer is better than a false "down"
const STATUS_TIMEOUT = 15000;
const SITE_TIMEOUT = 25000;

async function checkPage(s) {
  const cur = pages.get(s.url) || { name: s.name, url: s.url, indicator: 'unknown', text: '', incidents: [] };
  cur.name = s.name; cur.checking = true;
  pages.set(s.url, cur);
  try {
    const st = await fetch(s.url + '/api/v2/status.json', { signal: AbortSignal.timeout(STATUS_TIMEOUT) }).then((r) => r.json());
    const inc = await fetch(s.url + '/api/v2/incidents/unresolved.json', { signal: AbortSignal.timeout(STATUS_TIMEOUT) }).then((r) => r.json()).catch(() => null);
    Object.assign(cur, {
      indicator: st.status.indicator,
      text: st.status.description,
      incidents: inc && inc.incidents ? inc.incidents.slice(0, 2).map((i) => ({ name: i.name, impact: i.impact, url: i.shortlink, at: Date.parse(i.created_at) })) : [],
      at: Date.now(), error: null,
    });
  } catch (e) {
    // keep the last good reading rather than flashing "unreachable"
    cur.error = e.name === 'TimeoutError' ? 'timed out' : 'unreachable';
    if (!cur.at) { cur.indicator = 'unknown'; cur.text = cur.error; }
  } finally {
    cur.checking = false;
    pages.set(s.url, cur);
  }
}

async function checkSite(site) {
  const cur = sites.get(site.url) || { name: site.name, url: site.url, history: [] };
  cur.name = site.name || site.url.replace(/^https?:\/\//, '');
  cur.checking = true;
  sites.set(site.url, cur);
  const t0 = Date.now();
  let ok = false, code = 0;
  try {
    const r = await fetch(site.url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(SITE_TIMEOUT), headers: { 'User-Agent': 'life-dashboard uptime' } });
    code = r.status; ok = r.status < 400;
    if (r.body && r.body.cancel) r.body.cancel().catch(() => {});
  } catch {}
  const ms = Date.now() - t0;
  cur.history.push({ ok, ms, code, at: Date.now() });
  if (cur.history.length > 40) cur.history.shift();
  Object.assign(cur, { ok, code, ms, at: Date.now(), checking: false });
  sites.set(site.url, cur);
}

function refresh(cfg) {
  if (running) return;
  running = true;
  lastRun = Date.now();
  const wantPages = cfg.status_pages || DEFAULT_STATUS;
  const wantSites = cfg.sites || [];
  order = { pages: wantPages.map((p) => p.url), sites: wantSites.map((s) => s.url) };
  Promise.all([...wantPages.map(checkPage), ...wantSites.map(checkSite)])
    .catch(() => {})
    .finally(() => { running = false; });
}

function snapshot() {
  return {
    pages: order.pages.map((u) => pages.get(u)).filter(Boolean),
    sites: order.sites.map((u) => sites.get(u)).filter(Boolean),
    checking: running,
    at: lastRun,
  };
}

async function status(cfg, force) {
  // make sure every configured thing has a row, even before its first check
  for (const p of cfg.status_pages || DEFAULT_STATUS) if (!pages.has(p.url)) pages.set(p.url, { name: p.name, url: p.url, indicator: 'unknown', text: '', incidents: [], checking: true });
  for (const s of cfg.sites || []) if (!sites.has(s.url)) sites.set(s.url, { name: s.name || s.url, url: s.url, history: [], checking: true });
  if (!order.pages.length && !order.sites.length) {
    order = { pages: (cfg.status_pages || DEFAULT_STATUS).map((p) => p.url), sites: (cfg.sites || []).map((s) => s.url) };
  }
  if (force || Date.now() - lastRun > 60000) refresh(cfg);
  return snapshot();
}

module.exports = { status };
