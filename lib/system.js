'use strict';
/* CPU / RAM / GPU / disk / network, sampled only while someone is looking.
   CPU and RAM come from Node itself; the rest asks the OS:
     network   Windows netstat -e · Linux /proc/net/dev · macOS netstat -ib
     disks     Windows CIM · macOS / Linux df
     top       Windows tasklist · macOS / Linux ps
     gpu       nvidia-smi, where there is one */

const os = require('os');
const fs = require('fs');
const path = require('path');
const { run } = require('./util');
const PLAT = process.platform;

const HIST = 90;
const hist = { cpu: [], mem: [], gpu: [], rx: [], tx: [] };
const push = (k, v) => { hist[k].push(v); if (hist[k].length > HIST) hist[k].shift(); };

let lastCpu = null, lastNet = null, cores = [];
let gpu = null, disks = [], top = [], hasGpu = true;
let lastAsk = 0, timer = null, ticks = 0;

function cpuSample() {
  const cs = os.cpus();
  const now = cs.map((c) => { const t = c.times; return { idle: t.idle, total: t.user + t.nice + t.sys + t.idle + t.irq }; });
  if (lastCpu) {
    let idle = 0, total = 0;
    cores = now.map((c, i) => {
      const di = c.idle - lastCpu[i].idle, dt = c.total - lastCpu[i].total;
      idle += di; total += dt;
      return dt ? Math.round((1 - di / dt) * 100) : 0;
    });
    push('cpu', total ? Math.round((1 - idle / total) * 100) : 0);
  }
  lastCpu = now;
  push('mem', Math.round((1 - os.freemem() / os.totalmem()) * 100));
}

/** total bytes received / sent since boot, all interfaces except loopback */
async function netTotals() {
  if (PLAT === 'win32') {
    const m = (await run('netstat', ['-e'], { timeout: 4000 })).stdout.match(/Bytes\s+(\d+)\s+(\d+)/);
    return m ? { rx: +m[1], tx: +m[2] } : null;
  }
  if (PLAT === 'linux') {
    let text = '';
    try { text = fs.readFileSync('/proc/net/dev', 'utf8'); } catch { return null; }
    return parseProcNetDev(text);
  }
  return parseNetstatIb((await run('netstat', ['-ib'], { timeout: 4000 })).stdout);
}
function parseProcNetDev(text) {
  let rx = 0, tx = 0;
  for (const line of text.split('\n').slice(2)) {
    const [name, rest] = line.split(':');
    if (!rest || name.trim() === 'lo') continue;
    const c = rest.trim().split(/\s+/);
    rx += +c[0] || 0; tx += +c[8] || 0;
  }
  return { rx, tx };
}
/* macOS netstat -ib: one <Link#n> row per interface; counted from the right because the
   Address column is blank for some interfaces */
function parseNetstatIb(text) {
  let rx = 0, tx = 0, any = false;
  for (const line of text.split('\n').slice(1)) {
    const c = line.trim().split(/\s+/);
    if (c.length < 7 || !/^<Link#/.test(c[2]) || /^lo\d/.test(c[0])) continue;
    rx += +c[c.length - 5] || 0; tx += +c[c.length - 2] || 0; any = true;
  }
  return any ? { rx, tx } : null;
}

async function netSample() {
  const totals = await netTotals();
  if (!totals) return;
  const now = { ...totals, t: Date.now() };
  if (lastNet) {
    const dt = (now.t - lastNet.t) / 1000;
    push('rx', Math.max(0, (now.rx - lastNet.rx) / dt));
    push('tx', Math.max(0, (now.tx - lastNet.tx) / dt));
  }
  lastNet = now;
}

async function gpuSample() {
  if (!hasGpu) return;
  const r = await run('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits'], { timeout: 5000 });
  if (r.code !== 0) { hasGpu = false; gpu = null; return; }
  const [name, util, used, total, temp] = r.stdout.trim().split('\n')[0].split(',').map((s) => s.trim());
  gpu = { name: name.replace(/^NVIDIA\s+/, ''), util: +util, memUsed: +used, memTotal: +total, temp: +temp };
  push('gpu', +util);
}

/* df -kP: "Filesystem 1024-blocks Used Available Capacity Mounted-on". Real disks only */
function parseDf(text) {
  const out = [];
  for (const line of text.split('\n').slice(1)) {
    const c = line.trim().split(/\s+/);
    if (c.length < 6 || !c[0].startsWith('/dev/') || /^\/dev\/loop/.test(c[0])) continue;
    const mount = c.slice(5).join(' ');
    if (/^\/(System\/Volumes|boot|snap|private\/var\/vm)/.test(mount)) continue;
    out.push({ id: mount === '/' ? '/' : path.basename(mount), label: mount, size: +c[1] * 1024, free: +c[3] * 1024 });
  }
  return out;
}

async function diskSample() {
  if (PLAT !== 'win32') { disks = parseDf((await run('df', ['-kP'], { timeout: 6000 })).stdout); return; }
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID,Size,FreeSpace,VolumeName | ConvertTo-Json -Compress"], { timeout: 8000 });
  try {
    let j = JSON.parse(r.stdout); if (!Array.isArray(j)) j = [j];
    disks = j.map((d) => ({ id: d.DeviceID, label: d.VolumeName || '', size: d.Size, free: d.FreeSpace }));
  } catch {}
}

async function topSample() {
  if (PLAT !== 'win32') {
    const r = await run('ps', ['-axo', 'rss=,comm='], { timeout: 6000 });
    const agg = new Map();
    for (const line of r.stdout.split('\n')) {
      const m = line.match(/^\s*(\d+)\s+(.+)$/);
      if (!m) continue;
      const name = path.basename(m[2].trim());
      const e = agg.get(name) || { name, mem: 0, n: 0 };
      e.mem += (+m[1]) * 1024; e.n++;
      agg.set(name, e);
    }
    top = [...agg.values()].sort((a, b) => b.mem - a.mem).slice(0, 8);
    return;
  }
  const r = await run('tasklist', ['/fo', 'csv', '/nh'], { timeout: 6000 });
  const agg = new Map();
  for (const line of r.stdout.split('\n')) {
    const m = line.match(/^"([^"]+)","\d+","[^"]*","\d+","([\d.,\s]+)\s*K"/);
    if (!m) continue;
    const name = m[1].replace(/\.exe$/i, '');
    const kb = parseInt(m[2].replace(/[^\d]/g, ''), 10) || 0;
    const e = agg.get(name) || { name, mem: 0, n: 0 };
    e.mem += kb * 1024; e.n++;
    agg.set(name, e);
  }
  top = [...agg.values()].sort((a, b) => b.mem - a.mem).slice(0, 8);
}

function tick() {
  if (Date.now() - lastAsk > 60000) { clearInterval(timer); timer = null; return; }   // nobody watching
  ticks++;
  cpuSample();
  netSample();
  if (ticks % 2 === 0) gpuSample();
  if (ticks % 5 === 1) topSample();
  if (ticks % 30 === 1) diskSample();
}

function snapshot() {
  lastAsk = Date.now();
  if (!timer) { tick(); timer = setInterval(tick, 2000); }
  return {
    host: os.hostname(), uptime: os.uptime(), cpuName: (os.cpus()[0] || {}).model || '', cores,
    memTotal: os.totalmem(), memUsed: os.totalmem() - os.freemem(),
    gpu, disks, top, hist, at: Date.now(),
  };
}

module.exports = { snapshot, parseProcNetDev, parseNetstatIb, parseDf };
