#!/usr/bin/env node
/* LIFE.OS launcher — the same on Windows, macOS and Linux.

     npm start                    start the server in the background if it isn't running,
                                  then open the dashboard in its own app window
     npm start -- --browser       open it in a normal browser tab instead
     npm start -- --no-window     only make sure the server is running
     npm stop                     stop the background server

   The server's output goes to data/server.log. */
'use strict';

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PLAT = process.platform;
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);

const CONFIG_FILE = path.join(ROOT, 'config.json');
if (!fs.existsSync(CONFIG_FILE)) fs.copyFileSync(path.join(ROOT, 'config.example.json'), CONFIG_FILE);
const PORT = Number(process.env.LIFEOS_PORT) || JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')).port || 7777;
const URL = `http://127.0.0.1:${PORT}`;

const listening = () => new Promise((res) => {
  const s = net.connect(PORT, '127.0.0.1').once('connect', () => { s.destroy(); res(true); }).once('error', () => res(false));
});
/** is what's on the port actually LIFE.OS? */
const isLifeOS = () => new Promise((res) => {
  http.get(`${URL}/`, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => res(/LIFE\.OS/i.test(b))); })
    .on('error', () => res(false)).setTimeout(3000, function () { this.destroy(); res(false); });
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensureServer() {
  if (await listening()) {
    if (await isLifeOS()) return true;
    console.error(`port ${PORT} is taken by something else — change "port" in config.json, or set LIFEOS_PORT`);
    return false;
  }
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  const log = fs.openSync(path.join(ROOT, 'data', 'server.log'), 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'dash.js')], {
    cwd: ROOT, detached: true, windowsHide: true, stdio: ['ignore', log, log],
    env: { ...process.env, LIFEOS_PORT: String(PORT) },
  });
  child.unref();
  process.stdout.write('starting LIFE.OS');
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    if (await listening()) { console.log(' — ready'); return true; }
    if (i % 4 === 3) process.stdout.write('.');
  }
  console.error(`\nthe server didn't start — see ${path.join('data', 'server.log')}`);
  return false;
}

function findBrowser() {
  const H = os.homedir(), L = process.env.LOCALAPPDATA || '', PF = process.env.ProgramFiles || 'C:\\Program Files', PF86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const files = {
    win32: [`${PF}\\Google\\Chrome\\Application\\chrome.exe`, `${PF86}\\Google\\Chrome\\Application\\chrome.exe`, `${L}\\Google\\Chrome\\Application\\chrome.exe`,
      `${PF86}\\Microsoft\\Edge\\Application\\msedge.exe`, `${PF}\\Microsoft\\Edge\\Application\\msedge.exe`, `${PF}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`],
    darwin: ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser', 'Arc'].flatMap((a) =>
      [`/Applications/${a}.app/Contents/MacOS/${a}`, `${H}/Applications/${a}.app/Contents/MacOS/${a}`]),
  }[PLAT] || [];
  const found = files.find((f) => fs.existsSync(f));
  if (found) return found;
  if (PLAT === 'linux') {
    for (const b of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']) {
      for (const d of (process.env.PATH || '').split(':')) { const p = path.join(d, b); if (fs.existsSync(p)) return p; }
    }
  }
  return null;
}

/** a separate browser profile, so the app window keeps its own size and has no tabs or address bar */
function profileDir() {
  if (PLAT === 'win32') return path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'lifeos-shell');
  if (PLAT === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'lifeos-shell');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'lifeos-shell');
}

function openDefault() {
  const [bin, args] = PLAT === 'win32' ? ['cmd.exe', ['/c', 'start', '""', URL]] : PLAT === 'darwin' ? ['open', [URL]] : ['xdg-open', [URL]];
  spawn(bin, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => console.log(`open ${URL} in your browser`)).unref();
}

function openWindow() {
  const browser = flag('--browser') ? null : findBrowser();
  if (!browser) { openDefault(); return; }
  spawn(browser, [`--app=${URL}`, `--user-data-dir=${profileDir()}`, '--window-size=1280,760', '--no-first-run', '--no-default-browser-check'],
    { detached: true, stdio: 'ignore' }).on('error', openDefault).unref();
}

async function stop() {
  const ports = require('../lib/ports');
  const row = (await ports.list(true)).ports.find((p) => p.port === PORT);
  if (!row) { console.log(`nothing is running on port ${PORT}`); return; }
  try { process.kill(row.pid); console.log(`stopped LIFE.OS (pid ${row.pid})`); }
  catch (e) { console.error(`could not stop pid ${row.pid}: ${e.message}`); process.exitCode = 1; }
}

(async () => {
  if (argv[0] === 'stop') return stop();
  if (!(await ensureServer())) { process.exitCode = 1; return; }
  if (!flag('--no-window')) openWindow();
  console.log(URL);
})();
