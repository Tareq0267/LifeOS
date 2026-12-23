'use strict';
/* your own panels: any shell command from config.json becomes a live readout.
   Numeric output also gets a history for a sparkline. */

const { shell } = require('./util');

const state = new Map();   // name -> { out, err, code, at, ms, history[] }
const running = new Set();

async function runOne(c) {
  if (running.has(c.name)) return;
  running.add(c.name);
  const t0 = Date.now();
  try {
    const r = await shell(c.cmd, { timeout: (c.timeout || 15) * 1000, cwd: c.cwd });
    const prev = state.get(c.name) || { history: [] };
    const out = (r.stdout || '').replace(/\r/g, '').trimEnd().slice(0, 4000);
    const num = parseFloat((out.match(/-?\d+(\.\d+)?/) || [])[0]);
    const history = prev.history;
    if (!isNaN(num)) { history.push(num); if (history.length > 60) history.shift(); }
    state.set(c.name, { out, err: (r.stderr || '').trim().slice(0, 500), code: r.code, at: Date.now(), ms: Date.now() - t0, value: isNaN(num) ? null : num, history });
  } finally { running.delete(c.name); }
}

async function status(cfg, force) {
  const cmds = (cfg.commands || []).filter((c) => c && c.name && c.cmd);
  const due = cmds.filter((c) => {
    const s = state.get(c.name);
    return force || !s || Date.now() - s.at > (c.every || 30) * 1000;
  });
  // first run waits so the panel isn't empty; later runs refresh in the background
  const cold = due.filter((c) => !state.has(c.name));
  due.filter((c) => state.has(c.name)).forEach((c) => runOne(c));
  await Promise.all(cold.map(runOne));
  return {
    commands: cmds.map((c) => ({ name: c.name, cmd: c.cmd, every: c.every || 30, unit: c.unit || '', ...(state.get(c.name) || {}) })),
    at: Date.now(),
  };
}

module.exports = { status };
