#!/usr/bin/env node
'use strict';
/* Claude Code status line hook for LIFE.OS.
   Claude Code pipes session JSON on stdin; we save the plan limits + this session's
   context usage for the dashboard, then print a compact status line. */

const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, 'data');
const LIVE = path.join(DATA, 'live');

function writeAtomic(file, obj) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj));
    fs.renameSync(tmp, file);
  } catch {}
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { raw += d; });
process.stdin.on('end', () => {
  let j = {};
  try { j = JSON.parse(raw); } catch {}
  const now = Date.now();
  const cw = j.context_window || {};
  const rl = j.rate_limits || null;

  if (rl && (rl.five_hour || rl.seven_day)) writeAtomic(path.join(DATA, 'limits.json'), { rate_limits: rl, updatedAt: now });
  if (j.session_id && /^[\w-]+$/.test(j.session_id)) {
    writeAtomic(path.join(LIVE, `${j.session_id}.json`), {
      session_id: j.session_id,
      model: j.model && (j.model.display_name || j.model.id),
      context_pct: cw.used_percentage != null ? Math.round(cw.used_percentage) : null,
      context_size: cw.context_window_size || null,
      cost: j.cost && j.cost.total_cost_usd,
      cwd: j.workspace && j.workspace.current_dir || j.cwd,
      updatedAt: now,
    });
  }

  // prune live files for sessions quiet for 2 days
  try {
    for (const f of fs.readdirSync(LIVE)) {
      const p = path.join(LIVE, f);
      if (now - fs.statSync(p).mtimeMs > 2 * 864e5) fs.unlinkSync(p);
    }
  } catch {}

  const parts = [];
  if (j.model && j.model.display_name) parts.push(j.model.display_name);
  if (cw.used_percentage != null) parts.push(`ctx ${Math.round(cw.used_percentage)}%`);
  const left = (s) => {
    const m = Math.max(0, Math.round((s * 1000 - now) / 60000));
    return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m}m`;
  };
  if (rl && rl.five_hour) parts.push(`5h ${Math.round(rl.five_hour.used_percentage)}% ↻${left(rl.five_hour.resets_at)}`);
  if (rl && rl.seven_day) parts.push(`wk ${Math.round(rl.seven_day.used_percentage)}%`);
  process.stdout.write(parts.join(' · '));
});
