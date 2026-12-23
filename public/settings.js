/* ══════════════════════════════════════════════════════════════
   LIFE.OS — settings popover: every setting in one place.
   Opened with ',' or [settings] in the title bar. Looks and data live in
   the browser (localStorage); accounts and lists go to the server's
   /api/config, which writes .env and config.json.
   ══════════════════════════════════════════════════════════════ */
'use strict';

let settings = null;          // { scroll, cfg, confirm } while the settings popover is open

function openSettings() {
  settings = { scroll: 0, cfg: null, confirm: null };
  if (mode !== 'normal') mode = 'normal';
  showHelp = false;
  nav.level = 'overlay'; nav.px = 0; nav.py = 0;
  refreshSettings();
  dirty = true;
}
function closeSettings() { settings = null; nav.level = 'panels'; dirty = true; }
function toggleSettings() { if (settings) closeSettings(); else openSettings(); }
function refreshSettings() {
  api('/api/config').then((c) => { if (settings) { settings.cfg = c; dirty = true; } }).catch(() => {});
}

/** run a /api/config change, then refresh the popover and the panel that shows it */
function cfgChange(body, okMsg, panelId) {
  return post('/api/config', body).then((r) => {
    say(r.ok ? okMsg : r.error);
    if (panelId) loadPanel(panelId, true);
    refreshSettings();
  }).catch(() => say('could not reach the server'));
}

function askSetting(key, label, help, opts = {}) {
  askField({
    label, help, secret: !!opts.secret, value: opts.value || '',
    submit: (v) => cfgChange({ op: 'set', key, value: v }, label.toLowerCase() + ' saved ✓', opts.panel),
  });
}

/** a destructive button: the first press arms it, the second does it */
function confirmBtn(id, label, fn) {
  const armed = settings.confirm === id;
  return [armed ? '[sure?]' : label, () => { if (armed) { settings.confirm = null; fn(); } else settings.confirm = id; }, armed ? 'e' : 'dd'];
}

/** the rows of the popover, rebuilt every frame so they always show the live values */
function settingsRows() {
  const cfg = settings.cfg;
  const rows = [];
  const head = (label) => { if (rows.length) rows.push({ blank: true }); rows.push({ head: label }); };
  const row = (label, ctl, note) => rows.push({ label, ctl, note });
  const txt = (t, cls = 'b') => [t, null, cls];
  const shown = (v) => (v ? String(v) : '—');

  head('APPEARANCE');
  row('theme', [['‹', () => cycleTheme(-1), 'a'], txt(` ${THEMES[themeIdx].toUpperCase()} `), ['›', () => cycleTheme(1), 'a']],
    CRT.on ? 'used when the CRT is off' : null);
  row('crt tube', [[CRT.on ? '[on] ' : '[off]', CRT.toggle, CRT.on ? 'a' : 'd']], 'C');
  row('tube style', [['‹', () => CRT.next(-1), 'a'], txt(` ${CRT.name} `, CRT.on ? 'b' : 'd'), ['›', () => CRT.next(1), 'a']], 'T in CRT mode');
  row('text size', [['[-]', () => CRT.zoomBy(-1), 'a'], txt(` ${CRT.zoom > 0 ? '+' : ''}${CRT.zoom} `, CRT.on ? 'b' : 'd'), ['[+]', () => CRT.zoomBy(1), 'a']],
    CRT.on ? '+ / -' : 'CRT mode only');
  row('e-ink flash', [[EINK.flash ? '[on] ' : '[off]', EINK.toggleFlash, EINK.flash ? 'a' : 'd']],
    'page-turn flicker on the E-INK tubes');
  row('glass weather', [['‹', () => WEATHER.cycleMode(-1), 'a'], txt(` ${WEATHER.mode.toUpperCase()} `, CRT.on ? 'b' : 'd'), ['›', () => WEATHER.cycleMode(1), 'a']],
    CRT.on ? (WEATHER.mode === 'live' ? 'rain, fog… from the real weather' : null) : 'CRT mode only');
  row('  strength', [['‹', () => WEATHER.cycleStrength(-1), 'a'], txt(` ${WEATHER.strength.toUpperCase()} `, CRT.on ? 'b' : 'd'), ['›', () => WEATHER.cycleStrength(1), 'a']]);
  row('  lightning', [[WEATHER.lightning ? '[on] ' : '[off]', WEATHER.toggleLightning, WEATHER.lightning ? 'a' : 'd']], 'flashes in a thunderstorm');
  row('clock style', [[`[${bigStyle().name} ▸]`, () => { closeSettings(); openStyles(); }, 'a']]);

  head('LAYOUT');
  if (!isTouch) row('hints', [[keysOpen ? '[shown] ' : '[hidden]', toggleKeys, keysOpen ? 'a' : 'd']], 'bottom bar');
  row('layout', [['[edit pages & panels ▸]', () => { closeSettings(); openPicker(); }, 'a']], `${pages.length} pages · L`);
  row('reset', [confirmBtn('reset-layout', '[reset layout]', () => {
    pages = clonePages(DEFAULT_PAGES); pageIdx = 0; focus = 0; zoom = null; saveLayout(); say('layout reset');
  })]);

  head('NOTIFICATIONS');
  row('agent alerts', [[AG.notify ? '[on] ' : '[off]', toggleNotify, AG.notify ? 'a' : 'd']], 'when an agent needs you');
  row('status line', [['[connect]', installHook, 'a']], 'real limits from claude code');

  head('ACCOUNTS');
  if (!cfg) row('', [txt(`${spin()} loading…`, 'd')]);
  else {
    const key = (label, k, ask, opts = {}) => {
      const set = !!cfg[k];
      const ctl = [txt(opts.secret ? (set ? '(set) ' : '—     ') : shown(cfg[k]).slice(0, 18) + ' ', set ? 'b' : 'dd'),
        [set ? '[edit]' : '[set]', ask, 'a']];
      if (set && opts.clear !== false) ctl.push(confirmBtn('clear-' + k, '[x]', () => cfgChange({ op: 'set', key: k, value: '' }, label + ' cleared', opts.panel)));
      row(label, ctl, opts.note);
    };
    key('github user', 'github_user', () => askSetting('github_user', 'GITHUB USER', ['your github username — contribution graph, PRs, CI'], { value: cfg.github_user, panel: 'GITHUB' }), { panel: 'GITHUB' });
    key('github token', 'github_token', askToken, { secret: true, panel: 'PRS', note: 'optional, read-only' });
    key('wakatime key', 'wakatime_api_key', askWaka, { secret: true, panel: 'TIME' });
    key('spotify app', 'spotify_client_id', () => askSetting('spotify_client_id', 'SPOTIFY CLIENT ID',
      ['developer.spotify.com/dashboard → your app → client id', 'redirect uri: http://127.0.0.1:' + (cfg.port || 7777) + '/callback'], { panel: 'MUSIC' }),
    { secret: true, panel: 'MUSIC' });
    key('weather city', 'weather_city', askCity, { panel: 'CLOCK', note: cfg.weather_city ? null : 'blank = your timezone\'s city' });
    key('claude model', 'claude_model', () => askSetting('claude_model', 'CLAUDE MODEL', ['model id for the CLAUDE panel, e.g. claude-haiku-4-5'], { value: cfg.claude_model }), { clear: false });
  }

  const list = (title, name, items, labelOf, addLabel, add, panelId) => {
    head(title);
    if (!cfg) return;
    items.forEach((it, i) => row('', [txt(labelOf(it), ''), confirmBtn(`${name}:${i}:${labelOf(it)}`, '[x]',
      () => cfgChange({ op: 'remove', list: name, index: i }, 'removed', panelId))]));
    row('', [[addLabel, add, 'a']]);
  };
  if (cfg) {
    list('CLOCKS', 'clocks', cfg.clocks || [], (c) => `${c.name}  ${c.tz}`, '[+ add clock]', addClock, 'CLOCK');
    list('CALENDARS', 'calendars', cfg.calendars || [], (c) => c.name, '[+ add calendar]', addCalendar, 'CALENDAR');
    list('SITES', 'sites', cfg.sites || [], (c) => c.name, '[+ add site]', addSite, 'SERVICES');

    head('SERVER');
    const folders = [...(cfg.repo_roots || []), ...(cfg.repos || [])];
    row('repo folders', [txt(String(folders.length), 'b')], 'REPO_ROOTS / REPOS in .env');
    for (const f of folders) row('', [txt(String(f), 'd')]);
    row('news feeds', [txt(String((cfg.news_feeds || []).length), 'b')], 'config.json');
    row('commands', [txt(String((cfg.commands || []).length), 'b')], 'config.json');
    row('port', [txt(String(cfg.port || location.port), 'b')]);
  }
  return rows;
}

function cycleTheme(dir) { setTheme(themeIdx + dir); say('theme: ' + THEMES[themeIdx]); }

function drawSettings(s) {
  // a centred modal, sized like the layout picker
  const rows = settingsRows();
  const w = Math.min(92, s.cols - 4), h = Math.min(s.rows - 2, rows.length + 4);
  const x = Math.floor((s.cols - w) / 2), y = Math.floor((s.rows - h) / 2);
  s.hit(0, 0, s.cols, s.rows, () => {}, { quiet: true });               // modal
  s.fill(x, y, w, h, ' ', '');
  s.box({ x, y, w, h }, 'SETTINGS', true);
  button(s, x + w - 9, y, '[done]', closeSettings);

  const top = y + 2, bottom = y + h - 1;                                // exclusive
  const avail = bottom - top;
  settings.scroll = clamp(settings.scroll, 0, Math.max(0, rows.length - avail));
  const LX = x + 3, LW = 16, CX = LX + LW + 1, maxX = x + w - 2;

  for (let i = settings.scroll, ry = top; i < rows.length && ry < bottom; i++, ry++) {
    const r = rows[i];
    if (r.blank) continue;
    if (r.head) {
      s.text(LX, ry, r.head, 'a');
      s.text(LX + r.head.length + 1, ry, '─'.repeat(Math.max(0, maxX - LX - r.head.length - 1)), 'dd');
      continue;
    }
    if (r.label) s.trunc(LX, ry, r.label, 'd', LW);
    let cx = r.label ? CX : LX + 2;
    for (const [label, fn, cls] of r.ctl) {
      if (cx >= maxX) break;
      if (fn) { const n = button(s, cx, ry, label, fn, cls, maxX); if (!n) break; cx += n + 1; }
      else { s.trunc(cx, ry, label, cls, maxX - cx); cx += [...label].length + (label.endsWith(' ') ? 0 : 1); }
    }
    if (r.note && cx + 2 < maxX) s.trunc(cx + 1, ry, r.note, 'dd', maxX - cx - 1);
  }
  if (rows.length > avail) {
    const frac = settings.scroll / Math.max(1, rows.length - avail);
    s.put(x + w - 1, top + Math.round(frac * (avail - 1)), '█', 'a');
  }
}
