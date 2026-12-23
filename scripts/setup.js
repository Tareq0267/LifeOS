#!/usr/bin/env node
/* LIFE.OS setup — safe to run again at any time; it never overwrites what you've set.

     npm run setup              walk through it (every question can be skipped)
     npm run setup -- --yes     no questions, defaults only
     npm run doctor             just check what's installed and what's configured

   It creates config.json and .env from their examples, asks a few optional
   questions, checks the optional tools the panels use, and can add a desktop
   shortcut. Everything else is set up from inside the dashboard. */
'use strict';

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const readline = require('readline');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const env = require('../lib/env');
const ENV_FILE = path.join(ROOT, '.env');
const CONFIG_FILE = path.join(ROOT, 'config.json');
const args = new Set(process.argv.slice(2));
const CHECK_ONLY = args.has('--check');
const ASK = !CHECK_ONLY && !args.has('--yes') && process.stdin.isTTY;
const PLAT = process.platform;

/* ── output ── */
const tty = process.stdout.isTTY;
const c = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const green = c(32), dim = c(2), yellow = c(33), red = c(31), bold = c(1);
const ok = (s) => console.log(`  ${green('✓')} ${s}`);
const info = (s) => console.log(`  ${dim('·')} ${s}`);
const warn = (s) => console.log(`  ${yellow('!')} ${s}`);
const fail = (s) => console.log(`  ${red('✗')} ${s}`);
const head = (s) => console.log(`\n${bold(s)}`);

/* ── questions ── */
let rl = null;
function ask(q, def = '') {
  if (!ASK) return Promise.resolve(def);
  rl = rl || readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(`  ${q}${def ? dim(` [${def}]`) : ''} `, (a) => res(a.trim() || def)));
}
const yes = async (q, def = true) => /^y/i.test(await ask(`${q} ${dim(def ? '(Y/n)' : '(y/N)')}`, def ? 'y' : 'n'));

/* ── helpers ── */
function which(bin) {
  const exts = PLAT === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const e of exts) { const p = path.join(dir, bin + e); try { if (fs.statSync(p).isFile()) return p; } catch {} }
  }
  return null;
}
const portFree = (port) => new Promise((res) => {
  const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true)));
  s.listen(port, '127.0.0.1');
});
const tilde = (p) => p.replace(os.homedir(), '~');
const readConfig = () => JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));

/** Chrome / Edge / Chromium / Brave — for the dashboard's own app window */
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
  if (PLAT === 'linux') for (const b of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']) { const p = which(b); if (p) return p; }
  return null;
}

/* ── steps ── */
function checkNode() {
  const [maj, min] = process.versions.node.split('.').map(Number);
  if (maj < 18 || (maj === 18 && min < 17)) { fail(`Node ${process.versions.node} is too old — LIFE.OS needs 18.17 or newer (nodejs.org)`); process.exit(1); }
  ok(`Node ${process.versions.node}`);
}

function files() {
  if (!fs.existsSync(CONFIG_FILE)) {
    if (CHECK_ONLY) warn('no config.json yet — created on first start');
    else { fs.copyFileSync(path.join(ROOT, 'config.example.json'), CONFIG_FILE); ok('created config.json from config.example.json'); }
  } else ok('config.json');
  if (!fs.existsSync(ENV_FILE)) {
    if (CHECK_ONLY) warn('no .env yet — run: npm run setup');
    else { fs.copyFileSync(path.join(ROOT, '.env.example'), ENV_FILE); try { fs.chmodSync(ENV_FILE, 0o600); } catch {} ok('created .env from .env.example (private settings, never committed)'); }
  } else ok('.env');
  if (!CHECK_ONLY) fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
}

async function questions() {
  head('A few optional settings  ' + dim('(Enter skips — all of these can be changed later in [settings])'));
  const cur = env.parse(fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '');
  const updates = {};

  const city = await ask('Weather city — blank uses your timezone\'s city:', cur.WEATHER_CITY || '');
  if (city !== (cur.WEATHER_CITY || '')) updates.WEATHER_CITY = city || null;

  const gh = await ask('GitHub username — for the contribution graph and PRs:', cur.GITHUB_USER || '');
  if (gh !== (cur.GITHUB_USER || '')) updates.GITHUB_USER = gh || null;

  // folders whose sub-folders are git repos: suggest the usual places that exist here
  const H = os.homedir();
  const guesses = ['Projects', 'projects', 'code', 'Code', 'dev', 'src', 'repos', 'Developer', 'Documents/GitHub', 'source/repos', 'work']
    .map((d) => path.join(H, d)).filter((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
  const placeholder = /^~\/Projects;~\/Work$|C:\/Users\/you\//.test(cur.REPO_ROOTS || '');
  const def = !cur.REPO_ROOTS || placeholder ? guesses.map((d) => d.replace(/\\/g, '/')).join(';') : cur.REPO_ROOTS;
  const roots = await ask('Folders that hold your git projects (";"-separated):', def);
  if (roots !== (cur.REPO_ROOTS || '')) updates.REPO_ROOTS = roots || null;

  const cfg = readConfig();
  let port = cfg.port || 7777;
  if (!(await portFree(port))) warn(`port ${port} is in use — fine if that's LIFE.OS already running`);
  const p = Number(await ask('Port:', String(port)));
  if (p && p !== port) { cfg.port = p; fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2) + '\n'); ok(`port ${p} (Spotify's redirect URI is now http://127.0.0.1:${p}/callback)`); }

  if (Object.keys(updates).length) { env.setKeys(ENV_FILE, updates); ok(`saved ${Object.keys(updates).join(', ')} to .env`); }
}

function checks() {
  head('Optional tools  ' + dim('(each one only powers a panel or two — missing is fine)'));
  const has = (label, found, missing) => (found ? ok(label) : info(`${label} ${dim('— ' + missing)}`));
  has('git — REPOS panel, standup', which('git'), 'not found; repo status needs it');
  const br = findBrowser();
  has(`app window — ${br ? tilde(br) : ''}`, br, 'no Chrome/Edge/Chromium/Brave found; opens in your default browser instead');
  has('Claude Code — AGENTS, LIMITS, USAGE panels', fs.existsSync(path.join(os.homedir(), '.claude')), 'no ~/.claude yet; those panels stay empty');
  has('claude command — CLAUDE panel', which('claude') || fs.existsSync(path.join(os.homedir(), '.vscode', 'extensions')), 'set CLAUDE_BIN in .env if it lives somewhere unusual');
  has('nvidia-smi — GPU in SYSTEM', which('nvidia-smi'), 'no NVIDIA GPU tools; the GPU row is hidden');
  if (PLAT !== 'win32') has('lsof or ss — PORTS panel', which('lsof') || which('ss'), 'install lsof to list dev servers');

  const cur = env.parse(fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '');
  head('Accounts  ' + dim('(connect from inside the dashboard — guides in docs/connect/)'));
  const acct = (label, set, how) => (set ? ok(label) : info(`${label} ${dim('— ' + how)}`));
  acct('Spotify', cur.SPOTIFY_CLIENT_ID, 'NOW PLAYING: [settings] → spotify app');
  acct('Calendar', Object.keys(cur).some((k) => /^CALENDAR_\d+_URL$/.test(k) && cur[k]), 'CALENDAR panel → [+ connect a calendar]');
  acct('GitHub user', cur.GITHUB_USER, '[settings] → github user');
  acct('GitHub token', cur.GITHUB_TOKEN, 'optional, for review requests and private repos');
  acct('WakaTime', cur.WAKATIME_API_KEY, 'optional, editor time per project');
}

/* ── shortcut ── */
function shortcut() {
  const H = os.homedir();
  if (PLAT === 'win32') {
    const target = path.join(ROOT, 'LIFE.OS.bat');
    const ps = (lnk) => `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${lnk.replace(/'/g, "''")}');` +
      `$s.TargetPath='${target.replace(/'/g, "''")}';$s.WorkingDirectory='${ROOT.replace(/'/g, "''")}';$s.WindowStyle=7;$s.Description='LIFE.OS dashboard';$s.Save()`;
    const desktop = execFileSync('powershell.exe', ['-NoProfile', '-Command', '[Environment]::GetFolderPath("Desktop")'], { encoding: 'utf8' }).trim();
    const start = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    for (const dir of [desktop, start]) {
      if (!dir || !fs.existsSync(dir)) continue;
      execFileSync('powershell.exe', ['-NoProfile', '-Command', ps(path.join(dir, 'LIFE.OS.lnk'))]);
      ok(`shortcut: ${path.join(dir, 'LIFE.OS.lnk')}`);
    }
    return;
  }
  const sh = path.join(ROOT, 'lifeos.sh');
  try { fs.chmodSync(sh, 0o755); } catch {}
  if (PLAT === 'darwin') {
    const f = path.join(H, 'Desktop', 'LIFE.OS.command');
    fs.writeFileSync(f, `#!/bin/sh\nexec "${sh}"\n`, { mode: 0o755 });
    ok(`shortcut: ${tilde(f)}  ${dim('(double-click; it closes its Terminal window by itself)')}`);
    return;
  }
  const dir = path.join(process.env.XDG_DATA_HOME || path.join(H, '.local', 'share'), 'applications');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'lifeos.desktop');
  fs.writeFileSync(f, ['[Desktop Entry]', 'Type=Application', 'Name=LIFE.OS', 'Comment=Terminal-style personal dashboard',
    `Exec="${sh}"`, 'Icon=utilities-terminal', 'Terminal=false', 'Categories=Utility;', ''].join('\n'), { mode: 0o755 });
  ok(`app menu entry: ${tilde(f)}`);
}

(async () => {
  console.log(`\n${bold('LIFE.OS')} ${dim(CHECK_ONLY ? 'doctor' : 'setup')}  ${dim(tilde(ROOT))}`);
  head('Basics');
  checkNode();
  files();
  if (!CHECK_ONLY) await questions();
  checks();
  if (!CHECK_ONLY && (args.has('--shortcut') || (!args.has('--no-shortcut') && ASK && await yes('\nAdd a LIFE.OS shortcut to your desktop / app menu?')))) {
    try { shortcut(); } catch (e) { warn('could not add a shortcut: ' + e.message); }
  }
  if (rl) rl.close();
  const port = fs.existsSync(CONFIG_FILE) ? readConfig().port || 7777 : 7777;
  head('Start it');
  console.log(`  ${bold('npm start')}${dim('            opens the dashboard in its own window (starts the server if needed)')}`);
  console.log(`  ${bold('npm run server')}${dim('       just the server, in this terminal')}  →  http://127.0.0.1:${port}`);
  console.log(`  ${bold('npm stop')}${dim('             stops a background server')}`);
  console.log(`\n  Docs: README.md · docs/setup.md · docs/connect/ · docs/configuration.md · docs/troubleshooting.md\n`);
})();
