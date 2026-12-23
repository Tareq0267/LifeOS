'use strict';
/* WakaTime summaries (optional — needs wakatime_api_key in config) */

let memo = { at: 0, key: '', val: null };

async function status(cfg, force) {
  const key = cfg.wakatime_api_key;
  if (!key) return { configured: false };
  if (!force && memo.val && memo.key === key && Date.now() - memo.at < 10 * 60000) return memo.val;
  try {
    const r = await fetch('https://wakatime.com/api/v1/users/current/summaries?range=last_7_days', {
      // a personal OAuth token (waka_tok_…) goes as Bearer; a classic API key as Basic
      headers: { Authorization: /^waka_tok_/.test(key) ? 'Bearer ' + key : 'Basic ' + Buffer.from(key).toString('base64') },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? `wakatime ${r.status}: use a personal token from wakatime.com/oauth` : `wakatime ${r.status}`);
    const j = await r.json();
    const sum = (arr) => {
      const m = new Map();
      for (const d of j.data) for (const x of d[arr] || []) m.set(x.name, (m.get(x.name) || 0) + x.total_seconds);
      return [...m.entries()].map(([name, s]) => ({ name, mins: Math.round(s / 60) })).sort((a, b) => b.mins - a.mins).slice(0, 6);
    };
    const val = {
      configured: true,
      days: j.data.map((d) => ({ date: d.range.date, mins: Math.round(d.grand_total.total_seconds / 60) })),
      languages: sum('languages'), projects: sum('projects'), editors: sum('editors'),
      at: Date.now(),
    };
    memo = { at: Date.now(), key, val };
    return val;
  } catch (e) {
    return memo.val ? { ...memo.val, stale: e.message } : { configured: true, error: e.message };
  }
}

module.exports = { status };
