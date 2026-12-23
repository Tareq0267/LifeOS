'use strict';
/* shared helpers for the server modules — zero dependencies */

const { spawn } = require('child_process');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

/** run a program (no shell). resolves {code, stdout, stderr}; never rejects */
function run(bin, args = [], { timeout = 15000, cwd, input, verbatim } = {}) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false;
    let child;
    try {
      child = spawn(bin, args, { cwd, windowsHide: true, windowsVerbatimArguments: !!verbatim });
    } catch (e) {
      return resolve({ code: -1, stdout: '', stderr: String(e.message) });
    }
    const finish = (code) => { if (done) return; done = true; clearTimeout(t); resolve({ code, stdout: out, stderr: err }); };
    const t = setTimeout(() => { try { child.kill(); } catch {} finish(-2); }, timeout);
    child.stdout.on('data', (d) => { if (out.length < 4e6) out += d; });
    child.stderr.on('data', (d) => { if (err.length < 1e5) err += d; });
    child.on('error', (e) => { err += e.message; finish(-1); });
    child.on('close', finish);
    if (input != null) { child.stdin.end(input); }
  });
}

/** run a full command line through the platform shell (for user-defined commands) */
function shell(cmdline, { timeout = 15000, cwd } = {}) {
  return process.platform === 'win32'
    ? run('cmd.exe', ['/d', '/s', '/c', `"${cmdline}"`], { timeout, cwd, verbatim: true })   // cmd parses its own quotes
    : run('/bin/sh', ['-c', cmdline], { timeout, cwd });
}

/** ttl cache, single-flight, stale-while-revalidate: once there's a value, callers get it
    immediately and a refresh runs in the background. (force) waits for fresh data. */
function cached(ttl, fn) {
  let at = 0, val = null, inflight = null;
  const refresh = () => {
    if (!inflight) {
      inflight = (async () => {
        try { val = await fn(); at = Date.now(); return val; }
        finally { inflight = null; }
      })();
    }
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

/** limit concurrency of an async map */
async function pmap(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  });
  await Promise.all(workers);
  return out;
}

async function readJSON(file, fallback) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
}

/** write via temp file + rename so readers never see half a file */
async function writeJSON(file, obj) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(obj, null, 2), 'utf8');
  await fsp.rename(tmp, file);
}

const dayKey = (d) => {
  const dt = (d instanceof Date) ? d : new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

module.exports = { run, shell, cached, pmap, readJSON, writeJSON, dayKey, samePath, fs, fsp, path };
