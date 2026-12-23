/* ══════════════════════════════════════════════════════════════
   LIFE.OS — shell: pages, layout, chrome, input, polling.
   Panels live in panels-*.js and register themselves with panel().
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* ══ STATE ══ */
const THEMES = ['phosphor', 'cyberspace', 'amber', 'cyber', 'ice', 'synth', 'c64', 'lcd', 'paper'];
let themeIdx = 0;
try { themeIdx = Math.max(0, THEMES.indexOf(localStorage.getItem('lifeos.theme') || 'phosphor')); } catch {}

let mode = 'normal';          // normal | insert (journal) | prompt (claude) | field (setup input) | rename (page name)
let dirty = true;

const st = {
  sp: { state: 'loading' },
  usage: null, gh: null, news: null,
  journal: '', journalDate: '', journalStrip: [], journalStripInfo: [], jcur: 0,
  chat: [], chatIn: '', chatHist: [], chatHi: -1, chatBusy: false, chatScroll: 0,
  newsSel: 0, newsScroll: 0, newsFilter: 'ALL', newsFollow: true,
  art: null, artUrl: null,
  status: '', statusAt: 0, spNote: '',
  booting: true, bootLine: 0,
};
const say = (m) => { st.status = m; st.statusAt = Date.now(); dirty = true; };

/* ══ PAGES ══ */
const DEFAULT_PAGES = [
  { name: 'HOME', panels: ['MUSIC', 'CLOCK', 'CALENDAR', 'JOURNAL', 'FEED'] },
  { name: 'DEV', panels: ['REPOS', 'PRS', 'PORTS', 'SYSTEM'] },
  { name: 'AI', panels: ['AGENTS', 'LIMITS', 'USAGE', 'CLAUDE'] },
  { name: 'STATS', panels: ['GITHUB', 'TIME', 'SERVICES', 'COMMANDS'] },
];
const clonePages = (p) => p.map((x) => ({ name: x.name, panels: [...x.panels] }));
let pages = clonePages(DEFAULT_PAGES);
let pageIdx = 0;
let focus = 0;                 // index into the current page's panels
let zoom = null;               // panel id shown full-screen, or null
let showHelp = false;
let picker = null;             // { page, scroll } while the layout picker is open
let reader = null;             // { idx, scroll } while a news story is open
let styler = null;             // { prev, scroll } while the big-number style chooser is open
let field = null;              // { label, value, secret, help[], submit } while a setup input is open

const page = () => pages[pageIdx] || pages[0];
const overlayOpen = () => !!(picker || field || showHelp || styler || reader || settings);
const pagePanels = () => page().panels.filter((id) => PANELS[id]);
const focusedId = () => pagePanels()[focus];

let layoutTimer = null;
function saveLayout() {
  const data = { pages, pageIdx, bigStyle: bigStyleId };
  try { localStorage.setItem('lifeos.layout', JSON.stringify(data)); } catch {}
  clearTimeout(layoutTimer);
  layoutTimer = setTimeout(() => post('/api/layout', data).catch(() => {}), 400);
}
function applyLayout(data) {
  if (!data || !Array.isArray(data.pages) || !data.pages.length) return false;
  pages = data.pages.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.panels))
    .map((p) => ({ name: p.name.slice(0, 10), panels: p.panels.filter((id) => typeof id === 'string') }));
  if (!pages.length) { pages = clonePages(DEFAULT_PAGES); return false; }
  pageIdx = clamp(data.pageIdx | 0, 0, pages.length - 1);
  if (data.bigStyle && BIG_STYLES.some((b) => b.id === data.bigStyle)) setBigStyle(data.bigStyle);
  return true;
}

function goPage(i) {
  if (!pages.length) return;
  if (mode === 'insert') stopInsert();
  if (mode === 'prompt') mode = 'normal';
  pageIdx = (i + pages.length) % pages.length;
  focus = 0; zoom = null;
  saveLayout();
  lastRects = layout();                       // know the new panels before queueing their loads
  for (const e of queue.splice(0)) {
    if (lastRects[e.id] || PANELS[e.id].always) queue.push(e); else loading[e.id] = false;
  }
  pollVisible(true);
  CRT.flash();                                // e-ink: a page turn is a full refresh
  dirty = true;
}

/** jump to the page holding a panel (current page first) and focus it */
function reveal(id) {
  if (!pagePanels().includes(id)) {
    const i = pages.findIndex((p) => p.panels.includes(id));
    if (i < 0) { pages[pageIdx].panels.push(id); saveLayout(); }
    else goPage(i);
  }
  focus = Math.max(0, pagePanels().indexOf(id));
  dirty = true;
}

/* ══ LAYOUT ══
   panels flow into rows; row shapes depend on how many panels and how wide the window is */
function rowShape(n, C) {
  // the tube's text is bigger, so it splits to two columns later
  if (C < (CRT.on ? 128 : 150)) return Array.from({ length: Math.ceil(n / 2) }, (_, i) => Math.min(2, n - i * 2));
  return ({ 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3], 7: [4, 3], 8: [4, 4] })[n]
    || Array.from({ length: Math.ceil(n / 4) }, (_, i) => Math.min(4, n - i * 4));
}

function layout() {
  const C = S.cols, R = S.rows;
  const top = 1, H = R - 2;
  const rects = {};
  const ids = pagePanels();
  if (!ids.length) return rects;

  if (zoom && ids.includes(zoom)) { rects[zoom] = { x: 0, y: top, w: C, h: H }; return rects; }
  if (C < 100) { const id = ids[clamp(focus, 0, ids.length - 1)]; rects[id] = { x: 0, y: top, w: C, h: H }; return rects; }

  const shape = rowShape(ids.length, C);
  let k = 0, y = top;
  shape.forEach((count, ri) => {
    const h = ri === shape.length - 1 ? top + H - y : Math.floor(H / shape.length);
    const row = ids.slice(k, k + count);
    const weights = row.map((id) => PANELS[id].w || 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let x = 0;
    row.forEach((id, i) => {
      const w = i === row.length - 1 ? C - x : Math.floor(C * weights[i] / total);
      rects[id] = { x, y, w, h };
      x += w;
    });
    k += count; y += h;
  });
  return rects;
}

/* ══ DATA ══ */
const lastLoad = {};
const loading = {};

/* The browser only opens ~6 connections to the server, and the dashboard has more panels
   than that. Run at most two panel loads at a time so a slow one (news, github) never
   leaves a quick one (status) waiting. */
let inflight = 0;
const queue = [];
function pump() {
  while (inflight < 3 && queue.length) {
    const { run } = queue.shift();
    inflight++;
    const done = () => { if (!freed) { freed = true; inflight--; dirty = true; pump(); } };
    let freed = false;
    // a slow endpoint keeps loading in the background, but it stops holding up the queue
    setTimeout(done, 15000);
    run().catch(() => {}).finally(done);
  }
}
function loadPanel(id, force) {
  const p = PANELS[id];
  if (!p || loading[id]) return;
  if (!p.load && !p.src) return;
  loading[id] = true;
  lastLoad[id] = Date.now();
  const run = () => Promise.resolve(p.load ? p.load(force) : api(p.src + (force ? '?force=1' : '')).then((j) => { D[id] = j; }))
    .finally(() => { loading[id] = false; });
  // whatever you are looking at goes first
  const entry = { id, run };
  if (lastRects && lastRects[id]) queue.unshift(entry); else queue.push(entry);
  pump();
}

function visibleIds() {
  if (st.booting) return [];
  const r = lastRects || {};
  return Object.keys(r);
}

function pollVisible(forceStale) {
  const want = new Set(visibleIds());
  for (const id in PANELS) if (PANELS[id].always) want.add(id);
  const now = Date.now();
  for (const id of want) {
    const p = PANELS[id];
    if (!p || p.every === Infinity && lastLoad[id]) continue;
    if (!lastLoad[id] || now - lastLoad[id] >= p.every || (forceStale && !D[id] && !loading[id])) loadPanel(id);
  }
}
setInterval(() => pollVisible(false), 1000);

function reload() {
  say('reloading…');
  for (const id of new Set([...visibleIds(), ...Object.keys(PANELS).filter((k) => PANELS[k].always)])) loadPanel(id, true);
}

/* ══ ACTIONS ══ */
function setTheme(i) {
  themeIdx = (i + THEMES.length) % THEMES.length;
  document.documentElement.dataset.theme = CRT.on ? 'crt' : THEMES[themeIdx];
  try { localStorage.setItem('lifeos.theme', THEMES[themeIdx]); } catch {}
  dirty = true;
}
/** T and the title-bar label: the next colour theme, or the next tube in CRT mode */
function cycleLook(dir = 1) {
  if (CRT.on) CRT.next(dir); else { setTheme(themeIdx + dir); say('theme: ' + THEMES[themeIdx]); }
}
function setFocus(i) {
  if (i < 0) return;
  if (mode === 'insert') stopInsert();
  if (mode === 'prompt') mode = 'normal';
  focus = i; dirty = true;
}
function startInsert() { reveal('JOURNAL'); mode = 'insert'; st.jcur = st.journal.length; dirty = true; }
function stopInsert() { mode = 'normal'; saveJournal(); dirty = true; }
function startPrompt() { reveal('CLAUDE'); mode = 'prompt'; dirty = true; }
function toggleHelp() { showHelp = !showHelp; dirty = true; }
function toggleZoom(id) { zoom = zoom ? null : (id || focusedId()); if (zoom) focus = Math.max(0, pagePanels().indexOf(zoom)); CRT.flash(); dirty = true; }
function openStyles() { styler = { prev: bigStyleId, scroll: 0 }; if (mode !== 'normal') mode = 'normal'; nav.level = 'overlay'; nav.px = 0; nav.py = 0; dirty = true; }
function closeStyles(keep) {
  if (!keep && styler) setBigStyle(styler.prev);
  styler = null; nav.level = 'panels'; saveLayout(); dirty = true;
}
function openPicker() { picker = { page: pageIdx, scroll: 0, confirmDelete: false }; if (mode !== 'normal') mode = 'normal'; nav.level = 'overlay'; nav.px = 0; nav.py = 0; dirty = true; }
function closePicker() { picker = null; mode = 'normal'; nav.level = 'panels'; saveLayout(); pollVisible(true); dirty = true; }

/** a small modal text input for setup values (tokens, calendar links, city…) */
function askField(opts) {
  field = { value: '', help: [], ...opts };
  mode = 'field';
  dirty = true;
}
function submitField() {
  const f = field;
  field = null; mode = 'normal';
  if (f && f.value.trim()) Promise.resolve(f.submit(f.value.trim())).finally(() => { if (settings) refreshSettings(); });
  dirty = true;
}

/* ══ CHROME ══ */
let lastRects = {};
let hover = null, hoverKey = '';

function attention() {
  const a = D.AGENTS ? D.AGENTS.agents : [];
  return { turn: a.filter((x) => x.state === 'done' || (x.alive && !['working', 'idle', 'done', 'ended'].includes(x.state))), working: a.filter((x) => x.state === 'working') };
}

function drawTitle(s) {
  const d = new Date();
  s.fill(0, 0, s.cols, 1, ' ', '');
  s.text(0, 0, '▚▚ LIFE.OS', 'a');
  s.hit(0, 0, 10, 1, toggleHelp);

  // page tabs — on a narrow touch screen, showing every page's name never fits (and
  // there's no TAB key to fall back on), so show a guaranteed-to-fit prev/current/next
  // switcher instead of the full tab row
  let x = 12;
  const att = attention();
  if (isTouch && s.cols < 70) {
    const p = pages[pageIdx];
    const hasAgents = p.panels.includes('AGENTS') && att.turn.length;
    if (pages.length > 1) { s.text(x, 0, '‹', 'a'); s.hit(x, 0, 1, 1, () => goPage(pageIdx - 1)); }
    x += 2;
    const lbl = p.name + (hasAgents ? '•' : '');
    s.text(x, 0, lbl, hasAgents ? 'w' : 'b');
    s.hit(x, 0, lbl.length, 1, openPicker);
    x += lbl.length + 1;
    if (pages.length > 1) { s.text(x, 0, '›', 'a'); s.hit(x, 0, 1, 1, () => goPage(pageIdx + 1)); x += 2; }
  } else {
    pages.forEach((p, i) => {
      const hasAgents = p.panels.includes('AGENTS') && att.turn.length;
      const lbl = ` ${p.name}${hasAgents ? '•' : ''} `;
      if (x + lbl.length > s.cols * 0.5) return;
      s.text(x, 0, lbl, i === pageIdx ? 'rev' : hasAgents ? 'w' : 'd', lbl.length);
      s.hit(x, 0, lbl.length, 1, () => goPage(i));
      x += lbl.length + 1;
    });
  }
  const tabsEnd = x;

  // right side: agent attention, theme, layout — never allowed to run into the
  // page switcher/logo on the left, which a long attention message otherwise did
  let rx = s.cols;
  const right = (label, cls, fn) => {
    const min = tabsEnd + 1;
    let lbl = label;
    if (rx - lbl.length < min) {
      const avail = rx - min;
      if (avail <= 1) return;
      lbl = lbl.length > avail ? lbl.slice(0, avail - 1) + '…' : lbl;
    }
    rx -= lbl.length; s.text(rx, 0, lbl, cls); if (fn) s.hit(rx, 0, lbl.length, 1, fn); rx -= 2;
  };
  if (!isTouch || s.cols >= 70) right('[settings]', settings ? 'rev' : 'a', toggleSettings);
  if (!isTouch || s.cols >= 70) {
    right(CRT.on ? CRT.name : THEMES[themeIdx].toUpperCase(), 'd', () => cycleLook());
  }
  const compact = s.cols < 70;
  if (att.turn.length) right(compact ? `◆ ${att.turn.length}` : `◆ ${att.turn.length} agent${att.turn.length > 1 ? 's' : ''} waiting on you`, 'w', () => reveal('AGENTS'));
  else if (att.working.length) right(compact ? `${spin()} ${att.working.length}` : `${spin()} ${att.working.length} agent${att.working.length > 1 ? 's' : ''} working`, 'a', () => reveal('AGENTS'));

  // clock, centred in whatever space is left
  const clock = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  const date = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase();
  const mid = `${clock}  ${date}`;
  const cx = Math.floor((tabsEnd + rx - mid.length) / 2);
  if (cx > tabsEnd && cx + mid.length < rx) {
    s.text(cx, 0, clock, 'b');
    s.text(cx + clock.length + 2, 0, date, 'd');
  } else if (cx > tabsEnd - 4 && Math.floor((tabsEnd + rx - clock.length) / 2) > tabsEnd) {
    s.text(Math.floor((tabsEnd + rx - clock.length) / 2), 0, clock, 'b');
  }
}

let keysOpen = false;         // the key-hint row at the bottom right, collapsed until opened
try { keysOpen = localStorage.getItem('lifeos.hints') === '1'; } catch {}
function toggleKeys() {
  keysOpen = !keysOpen;
  try { localStorage.setItem('lifeos.hints', keysOpen ? '1' : '0'); } catch {}
  dirty = true;
}

function drawStatus(s) {
  const y = s.rows - 1;
  s.fill(0, y, s.cols, 1, ' ', '');
  const keyBtns =
    mode === 'insert' ? [['ESC:save', stopInsert]] :
    mode === 'prompt' ? [['ESC:cancel', () => { mode = 'normal'; }], ['ENTER:send', sendChat]] :
    mode === 'field' ? [['ESC:cancel', () => { field = null; mode = 'normal'; }], ['ENTER:save', submitField]] :
    reader ? [['←→:story', null], ['↑↓:scroll', null], ['⏎:browser', () => { const it = readerItem(); if (it) openUrl(it.url); }], ['D:discussion', null], ['ESC:close', closeReader]] :
    settings ? [['←↑↓→:move', null], ['⏎:press', null], ['j/k:scroll', null], ['ESC:done', closeSettings]] :
    styler ? [['←↑↓→ / 1-0:preview', null], ['⏎:use', () => closeStyles(true)], ['ESC:cancel', () => closeStyles(false)]] :
    picker ? [['←↑↓→:move', null], ['⏎:toggle', null], ['ESC:done', closePicker]] :
    nav.level === 'inside' ? [['←↑↓→:select', null], ['⏎:press', () => navPress()], ['SHIFT+←→:panel', null], ['ESC:back', () => { nav.level = 'panels'; }]] :
    nav.level === 'top' || nav.level === 'bottom' ? [['←→:move', null], ['⏎:press', () => navPress()], ['ESC:back', () => { nav.level = 'panels'; }]] :
    // on touch, page/zoom/theme/help all already have a direct tap target elsewhere
    // (the page switcher and [+]/theme-label/logo in the title bar) — this whole
    // keyboard-only row would otherwise crowd the panel tabs off a narrow screen
    isTouch ? [] :
    !keysOpen ? [['[+hints]', toggleKeys]] :
    [['TAB:page', () => goPage(pageIdx + 1)], ['←↑↓→:select', null], ['SHIFT+←↑↓→:panel', null], ['⏎:enter', () => { nav.level = 'inside'; nav.at = Date.now(); navPick(); }], ['Z:zoom', () => toggleZoom()], ['L:layout', openPicker], ['T:theme', () => cycleLook()], ['C:crt', CRT.toggle], [',:settings', openSettings], ['?:help', toggleHelp], ['[-]', toggleKeys]];
  // on touch there's no keyboard to act on a bare hint (fn === null) — drop those so
  // the room goes to the panel tabs below, which are the only way to switch without keys
  const shownBtns = isTouch ? keyBtns.filter(([, fn]) => fn) : keyBtns;
  const keys = shownBtns.map((b) => b[0]).join(' ');
  const budget = s.cols - keys.length - 2;

  let x = 0;
  const ids = pagePanels();
  const full = ids.reduce((n, id, i) => n + ` ${i + 1}:${PANELS[id].id} `.length, 0);
  const terse = full > budget * 0.7;
  ids.forEach((id, i) => {
    const lbl = terse ? ` ${i + 1} ` : ` ${i + 1}:${id} `;
    if (x + lbl.length > budget) return;
    s.text(x, y, lbl, i === focus ? 'rev' : 'd', lbl.length);
    s.hit(x, y, lbl.length, 1, () => { setFocus(i); if (zoom) zoom = id; });
    x += lbl.length;
  });
  if (terse && ids[focus] && x + ids[focus].length + 1 <= budget) { s.text(x + 1, y, ids[focus], 'a'); x += ids[focus].length + 1; }

  const msg = (st.status && Date.now() - st.statusAt < 6000) ? st.status : '';
  if (msg && budget - x > 6) s.trunc(x + 2, y, msg, 'w', budget - x - 2);

  let kx = s.cols - keys.length - 1;
  for (const [label, fn] of shownBtns) {
    s.text(kx, y, label, fn ? 'd' : 'dd', label.length);
    if (fn) s.hit(kx, y, label.length, 1, fn);
    kx += label.length + 1;
  }
}

const HELP = [
  '',
  '  KEYS',
  '',
  '  TAB       next page             SHIFT+TAB  previous page',
  '  ← ↑ ↓ →   move inside the focused panel (lists scroll at the end)',
  '  SHIFT+← ↑ ↓ →   move between panels · ENTER presses · ESC lets go',
  '  [ ]       prev / next page      1..9  focus panel',
  '  Z         zoom panel            C     CRT on / off',
  '  L         layout: pick panels   T     cycle theme',
  '  + -       CRT text size         ,     settings',
  '  i         write journal         /     ask claude',
  '  j / k     scroll                R     reload',
  '  ↑ from the top panels reaches the tabs and [settings] ? help',
  '',
  '  MOUSE',
  '',
  '  Anything that highlights on hover is clickable. Page tabs',
  '  are top-left, [settings] top-right, [+] zooms a panel.',
  '  The wheel scrolls lists. Setup buttons ask for links/keys.',
  '',
];

function drawHelp(s) {
  const w = 64, h = HELP.length + 2;
  const x = Math.floor((s.cols - w) / 2), y = Math.floor((s.rows - h) / 2);
  s.hit(0, 0, s.cols, s.rows, toggleHelp, { quiet: true });
  s.fill(x, y, w, h, ' ', '');
  s.box({ x, y, w, h }, 'HELP', true);
  HELP.forEach((ln, i) => s.text(x + 1, y + 1 + i, ln, /^(KEYS|MOUSE)$/.test(ln.trim()) ? 'a' : '', w - 2));
  button(s, x + w - 6, y, '[x]', toggleHelp);
  button(s, x + 3, y + h - 1, CRT.on ? '[crt: on]' : '[crt: off]', CRT.toggle);          // reachable on touch too
  if (CRT.on) button(s, x + 14, y + h - 1, `[tube: ${CRT.name}]`, () => CRT.next(1));
  button(s, x + w - 14, y + h - 1, '[settings]', openSettings);
}

/* ── the layout picker: pages on the left, panels on the right ── */
function drawPicker(s) {
  const w = Math.min(92, s.cols - 4), h = Math.min(s.rows - 2, Object.keys(PANELS).length + 12);
  const x = Math.floor((s.cols - w) / 2), y = Math.floor((s.rows - h) / 2);
  s.hit(0, 0, s.cols, s.rows, () => {}, { quiet: true });          // modal
  s.fill(x, y, w, h, ' ', '');
  s.box({ x, y, w, h }, 'LAYOUT', true);
  button(s, x + w - 9, y, '[done]', closePicker);

  const pg = pages[picker.page] || pages[0];
  const lx = x + 2, lw = 18;
  let ly = y + 2;
  s.text(lx, ly, 'PAGES', 'd'); ly += 2;
  pages.forEach((p, i) => {
    const on = i === picker.page;
    const renaming = on && mode === 'rename';
    const label = renaming ? (p.name + (blinkOn() ? '█' : ' ')) : p.name;
    s.text(lx, ly, ` ${label.padEnd(lw - 5)}${String(p.panels.length).padStart(2)} `, on ? 'rev' : '', lw);
    s.hit(lx, ly, lw, 1, () => { picker.page = i; picker.confirmDelete = false; if (mode === 'rename') mode = 'normal'; });
    ly++;
  });
  ly++;
  const act = (label, fn, cls) => { if (ly < y + h - 1) { button(s, lx, ly, label, fn, cls); ly++; } };
  if (pages.length < 9) act('[+ new page]', () => { pages.push({ name: 'PAGE' + (pages.length + 1), panels: [] }); picker.page = pages.length - 1; mode = 'rename'; saveLayout(); });
  act(mode === 'rename' ? '[enter: done]' : '[rename]', () => { mode = mode === 'rename' ? 'normal' : 'rename'; saveLayout(); });
  act('[◀ move] ', () => movePage(-1), 'a');
  act('[move ▶] ', () => movePage(1), 'a');
  if (pages.length > 1) act(picker.confirmDelete ? '[sure? delete]' : '[delete page]', () => {
    if (!picker.confirmDelete) { picker.confirmDelete = true; return; }
    pages.splice(picker.page, 1);
    picker.page = clamp(picker.page, 0, pages.length - 1);
    pageIdx = clamp(pageIdx, 0, pages.length - 1);
    picker.confirmDelete = false; focus = 0; zoom = null;
    saveLayout();
  }, picker.confirmDelete ? 'e' : 'd');
  ly++;
  act('[reset all]', () => { pages = clonePages(DEFAULT_PAGES); picker.page = 0; pageIdx = 0; focus = 0; zoom = null; saveLayout(); say('layout reset'); }, 'd');

  // divider
  for (let j = y + 1; j < y + h - 1; j++) s.put(lx + lw + 1, j, '│', 'dd');

  // panel list for the selected page
  const px = lx + lw + 3, pw = x + w - 2 - px;
  let py = y + 2;
  s.trunc(px, py, `PANELS ON ${pg.name}`, 'd', pw);
  const tip = pg.panels.length > 6 ? 'tip: 4–6 per page feels calm' : 'click to toggle · arrows reorder';
  s.text(px + pw - tip.length, py, tip, pg.panels.length > 6 ? 'w' : 'dd');
  py += 2;
  const ids = Object.keys(PANELS);          // fixed order, so toggling never moves the row under the cursor
  const avail = y + h - 1 - py;
  picker.scroll = clamp(picker.scroll, 0, Math.max(0, ids.length - avail));
  for (let i = picker.scroll; i < ids.length && py < y + h - 1; i++, py++) {
    const id = ids[i];
    const p = PANELS[id];
    const on = pg.panels.includes(id);
    const pos = pg.panels.indexOf(id);
    s.text(px, py, on ? `[■]` : '[ ]', on ? 'a' : 'dd', 3);
    s.text(px + 4, py, on ? String(pos + 1) : ' ', 'd', 1);
    s.trunc(px + 6, py, p.title, on ? 'b' : '', 18);
    const others = pages.filter((q, qi) => qi !== picker.page && q.panels.includes(id)).map((q) => q.name);
    const blurbW = pw - 6 - 19 - (on ? 7 : 0);
    s.trunc(px + 25, py, p.blurb + (others.length ? `  (on ${others.join(', ')})` : ''), 'd', blurbW);
    s.hit(px, py, pw - (on ? 7 : 0), 1, () => {
      if (on) pg.panels.splice(pos, 1); else pg.panels.push(id);
      if (picker.page === pageIdx) { focus = 0; zoom = null; }
      saveLayout();
    });
    if (on) {
      button(s, px + pw - 6, py, '[↑]', () => { if (pos > 0) { [pg.panels[pos - 1], pg.panels[pos]] = [pg.panels[pos], pg.panels[pos - 1]]; saveLayout(); } }, pos > 0 ? 'a' : 'dd');
      button(s, px + pw - 3, py, '[↓]', () => { if (pos < pg.panels.length - 1) { [pg.panels[pos + 1], pg.panels[pos]] = [pg.panels[pos], pg.panels[pos + 1]]; saveLayout(); } }, pos < pg.panels.length - 1 ? 'a' : 'dd');
    }
  }
}

function movePage(dir) {
  const i = picker.page, j = i + dir;
  if (j < 0 || j >= pages.length) return;
  [pages[i], pages[j]] = [pages[j], pages[i]];
  if (pageIdx === i) pageIdx = j; else if (pageIdx === j) pageIdx = i;
  picker.page = j;
  saveLayout();
}

/* ── news reader: the publisher's own summary, inside the app ── */
const readerMeta = new Map();          // url -> page preview tags (or { loading })

function openReader(idx) {
  const items = feedItems();
  if (!items[idx]) return;
  st.newsSel = idx; st.newsFollow = true;
  reader = { idx, scroll: 0 };
  if (mode !== 'normal') mode = 'normal';
  const it = items[idx];
  if (it.url && !readerMeta.has(it.url)) {
    readerMeta.set(it.url, { loading: true });
    api('/api/article?u=' + encodeURIComponent(it.url))
      .then((m) => { readerMeta.set(it.url, m); dirty = true; })
      .catch(() => { readerMeta.set(it.url, { error: 'request failed' }); dirty = true; });
  }
  dirty = true;
}
function closeReader() { reader = null; dirty = true; }
function readerStep(dir) {
  const n = feedItems().length;
  if (!reader || !n) return;
  openReader(clamp(reader.idx + dir, 0, n - 1));
}
const readerItem = () => (reader ? feedItems()[reader.idx] : null);

/** the best summary we have: the feed's, unless the page's own is clearly fuller */
function readerText(it, meta) {
  const feed = (it.summary || []).filter(Boolean);
  const feedLen = feed.join(' ').length;
  const page = meta && meta.description ? meta.description : '';
  const clipped = /(\.\.\.|…)$/.test(feed.join(' ').trim());
  if (page && (feedLen < 60 || (clipped && page.length > feedLen * 0.8))) return { paras: [page], from: 'page' };
  if (feedLen) return { paras: feed, from: 'feed' };
  if (page) return { paras: [page], from: 'page' };
  return { paras: [], from: null };
}

function drawReader(s) {
  const it = readerItem();
  if (!it) { reader = null; return; }
  const meta = it.url ? readerMeta.get(it.url) : null;
  const w = Math.min(s.cols - 4, 104), h = s.rows - 2;
  const x = Math.floor((s.cols - w) / 2), y = 1;
  const X = x + 3, W = w - 6;
  s.hit(0, 0, s.cols, s.rows, () => {}, { quiet: true });
  s.fill(x, y, w, h, ' ', '');
  s.box({ x, y, w, h }, `${it.source} · ${reader.idx + 1}/${feedItems().length}`, true);
  button(s, x + w - 6, y, '[x]', closeReader, 'a');

  // body lines, built first so they can scroll
  const lines = [];                                        // [text, cls] or { image }
  const metaBits = [it.group, it.time ? ago(it.time) + ' ago' : null, it.author || (meta && meta.author) ? 'by ' + (it.author || meta.author) : null, meta && meta.site ? meta.site : null].filter(Boolean);
  lines.push([metaBits.join('  ·  '), 'd']);
  lines.push(['', '']);
  for (const ln of wrap(it.title, W)) lines.push([ln, 'b']);
  if (it.score || it.comments) lines.push([`▲ ${it.score || 0} points  ·  ▸ ${it.comments || 0} comments`, 'a2']);
  if (it.stars) lines.push([`★ ${fmt(it.stars)} stars today${it.lang ? '  ·  ' + it.lang : ''}`, 'a2']);
  lines.push(['', '']);

  const image = (meta && meta.image) || it.image;
  if (image) {
    const imgH = Math.min(13, Math.max(6, Math.floor(h * 0.3)));
    const imgW = Math.min(W, Math.round(imgH * CH / CW * 1.78));
    lines.push({ image, imgW, imgH });
    lines.push(['', '']);
  }

  const { paras, from } = readerText(it, meta);
  if (paras.length) {
    paras.forEach((p, i) => { for (const ln of wrap(p, W)) lines.push([ln, '']); if (i < paras.length - 1) lines.push(['', '']); });
    lines.push(['', '']);
    lines.push([from === 'page' ? '— summary from the article page' : `— summary from the ${it.source.toLowerCase()} feed`, 'dd']);
  } else if (meta && meta.loading) {
    lines.push([`${spin()} reading the article page for its summary…`, 'd']);
  } else {
    lines.push([meta && meta.error ? `no summary: ${meta.error}` : "this site doesn't publish a summary — open it to read", 'd']);
  }

  // layout: body area above a fixed footer
  const bodyTop = y + 2, bodyBottom = y + h - 4;
  const rowsNeeded = lines.reduce((n, l) => n + (l.image ? l.imgH : 1), 0);
  const avail = bodyBottom - bodyTop;
  reader.scroll = clamp(reader.scroll, 0, Math.max(0, rowsNeeded - avail));
  let row = bodyTop - reader.scroll;
  for (const l of lines) {
    if (l.image) {
      if (row >= bodyTop && row + l.imgH <= bodyBottom) {
        const ix = X + Math.floor((W - l.imgW) / 2);
        s.image(ix, row, l.imgW, l.imgH, '/api/art?u=' + encodeURIComponent(l.image));
      }
      row += l.imgH;
      continue;
    }
    if (row >= bodyTop && row < bodyBottom) s.text(X, row, l[0], l[1], W);
    row++;
  }
  if (rowsNeeded > avail) {
    const frac = reader.scroll / Math.max(1, rowsNeeded - avail);
    s.put(x + w - 1, bodyTop + Math.round(frac * (avail - 1)), '█', 'a');
  }

  // footer
  s.text(X, y + h - 3, '─'.repeat(W), 'dd', W);
  const fy = y + h - 2;
  let fx = X;
  fx += button(s, fx, fy, '[‹ prev]', () => readerStep(-1), reader.idx > 0 ? 'a' : 'dd') + 2;
  fx += button(s, fx, fy, '[open in browser]', () => openUrl(it.url), 'a') + 2;
  if (it.discuss) fx += button(s, fx, fy, '[discussion]', () => openUrl(it.discuss), 'a') + 2;
  fx += button(s, fx, fy, '[copy link]', () => copyText(it.url), 'd') + 2;
  const nx = '[next ›]';
  button(s, X + W - nx.length, fy, nx, () => readerStep(1), reader.idx < feedItems().length - 1 ? 'a' : 'dd');
}

/* ── big-number style chooser: every style showing the live time ── */
function drawStyles(s) {
  const w = Math.min(s.cols - 4, 156), h = s.rows - 2;
  const x = Math.floor((s.cols - w) / 2), y = 1;
  s.hit(0, 0, s.cols, s.rows, () => {}, { quiet: true });
  s.fill(x, y, w, h, ' ', '');
  s.box({ x, y, w, h }, 'CLOCK STYLE', true);
  button(s, x + w - 20, y, '[cancel]', () => closeStyles(false), 'd');
  button(s, x + w - 11, y, '[done]', () => closeStyles(true), 'a');
  s.trunc(x + 2, y + 1, 'pick a style — it applies to the clock, temperature and coding time. ESC cancels.', 'd', w - 4);

  const d = new Date();
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const temp = D.CLOCK && D.CLOCK.now ? `${Math.round(D.CLOCK.now.temp)}°` : '31°';
  const cardW = 46, cardH = 9;
  const perRow = Math.max(1, Math.floor((w - 2) / (cardW + 1)));
  const gx = x + Math.floor((w - perRow * (cardW + 1) + 1) / 2);
  const top = y + 3, visibleRows = Math.max(1, Math.floor((h - 4) / cardH));
  const totalRows = Math.ceil(BIG_STYLES.length / perRow);
  styler.scroll = clamp(styler.scroll, 0, Math.max(0, totalRows - visibleRows));

  BIG_STYLES.forEach((st, i) => {
    const row = Math.floor(i / perRow) - styler.scroll, col = i % perRow;
    if (row < 0 || row >= visibleRows) return;
    const cx = gx + col * (cardW + 1), cy = top + row * cardH;
    const on = st.id === bigStyleId;
    s.box({ x: cx, y: cy, w: cardW, h: cardH - 1 }, `${i + 1}. ${st.name}`, on);
    if (on) s.text(cx + cardW - 10, cy, ' ✓ using ', 'rev');
    // preview: time, and the temperature if it fits beside it
    const tw = bigWidth(time, st.id), pw = bigWidth(temp, st.id);
    const both = tw + pw + 3 <= cardW - 4;
    const total = both ? tw + 3 + pw : tw;
    const px = cx + Math.max(2, Math.floor((cardW - total) / 2));
    const py = cy + 1 + Math.max(0, Math.floor((cardH - 2 - st.rows) / 2));
    bigText(s, px, py, time, 'a', st.id, { tag: 'chooser' });
    if (both) bigText(s, px + tw + 3, py, temp, 'b', st.id, { tag: 'chooser' });
    s.hit(cx, cy, cardW, cardH - 1, () => { setBigStyle(st.id); say(`clock style: ${st.name}`); });
  });
  if (totalRows > visibleRows) s.trunc(x + 2, y + h - 1, ` ↓ more styles (${styler.scroll + visibleRows}/${totalRows} rows) `, 'd', 30);
}

function drawField(s) {
  const f = field;
  const w = Math.min(84, s.cols - 4), h = 7 + f.help.length;
  const x = Math.floor((s.cols - w) / 2), y = Math.floor((s.rows - h) / 2);
  s.hit(0, 0, s.cols, s.rows, () => { field = null; mode = 'normal'; }, { quiet: true });
  s.hit(x, y, w, h, () => {}, { quiet: true, cursor: 'text' });
  s.fill(x, y, w, h, ' ', '');
  s.box({ x, y, w, h }, f.label, true);
  f.help.forEach((ln, i) => s.trunc(x + 2, y + 2 + i, ln, 'd', w - 4));
  const iy = y + 3 + f.help.length;
  s.text(x + 2, iy, '❯', 'a');
  const shown = f.secret ? '•'.repeat(Math.min(f.value.length, 60)) : f.value;
  const room = w - 8;
  const vis = shown.slice(Math.max(0, shown.length - room));
  s.text(x + 4, iy, vis || '', '', room);
  if (!f.value) s.text(x + 4, iy, 'type or paste (ctrl+v)', 'dd', room);
  s.put(x + 4 + (f.value ? vis.length : 0), iy, ' ', blinkOn() ? 'rev' : '');
  button(s, x + w - 17, y + h - 1, '[cancel]', () => { field = null; mode = 'normal'; }, 'd');
  button(s, x + w - 8, y + h - 1, '[save]', submitField, 'a');
}

/* ══ BOOT ══ */
const BOOT_LINES = [
  '',
  '   ██   ██ ██████ ██████   ██████  ██████',
  '   ██   ██ ██     ██       ██  ██  ██',
  '   ██   ██ ████   ████     ██  ██  ██████',
  '   ██   ██ ██     ██       ██  ██      ██',
  '   ████ ██ ██     ██████   ██████  ██████',
  '',
  '   L I F E . O S        v2.0',
  '',
  '   [  OK  ] mounting local transcripts',
  '   [  OK  ] indexing git repositories',
  '   [  OK  ] attaching to claude sessions',
  '   [  OK  ] opening news relays',
  '   [  OK  ] spotify bridge armed',
  '',
  '   starting shell…',
];

function drawBoot(s) {
  const y0 = Math.max(0, Math.floor((s.rows - BOOT_LINES.length) / 2));
  const x0 = Math.max(0, Math.floor((s.cols - 46) / 2));
  for (let i = 0; i < Math.min(st.bootLine, BOOT_LINES.length); i++) {
    const ln = BOOT_LINES[i];
    const cls = ln.includes('[  OK  ]') ? '' : ln.includes('█') ? 'a' : 'b';
    s.text(x0, y0 + i, ln, cls);
    if (ln.includes('[  OK  ]')) s.text(x0 + 3, y0 + i, '[  OK  ]', 'a');
  }
  if (st.bootLine < BOOT_LINES.length && blinkOn()) s.text(x0, y0 + st.bootLine, '█', 'a');
}

/* ══ FRAME ══ */
function frame() {
  S.clear();
  if (st.booting) {
    drawBoot(S);
  } else {
    drawTitle(S);
    const rects = layout();
    lastRects = rects;
    const ids = pagePanels();
    focus = clamp(focus, 0, Math.max(0, ids.length - 1));
    if (!ids.length) {
      const msg = `${page().name} is empty`;
      S.text(Math.floor((S.cols - msg.length) / 2), Math.floor(S.rows / 2) - 1, msg, 'b');
      const lbl = '[+ add panels]';
      button(S, Math.floor((S.cols - lbl.length) / 2), Math.floor(S.rows / 2) + 1, lbl, openPicker);
    }
    for (const id of ids) {
      const r = rects[id];
      if (!r) continue;
      const i = ids.indexOf(id);
      S.hit(r.x, r.y, r.w, r.h, () => {}, { quiet: true });
      try {
        PANELS[id].draw(S, r, i === focus);
      } catch (e) {
        S.box(r, id, i === focus);
        S.trunc(r.x + 2, r.y + 2, 'panel crashed: ' + e.message, 'e', r.w - 4);
        console.error(id, e);
      }
      if (r.w > 24 && r.h > 3) button(S, r.x + r.w - 5, r.y, zoom === id ? '[-]' : '[+]', () => toggleZoom(id), 'd');
    }
    if (overlayOpen()) {
      S.dim();
      S.hits = S.hits.filter((h) => h.y === S.rows - 1);   // background stays visible but inert
      S.hits.forEach((h, i) => { h.i = i; });
    }
    drawStatus(S);
    S.overlayFrom = overlayOpen() ? S.hits.length : Infinity;
    S.imagesFrom = overlayOpen() ? S.images.length : Infinity;
    if (picker) drawPicker(S);
    if (styler) drawStyles(S);
    if (reader) drawReader(S);
    if (settings) drawSettings(S);
    if (field) drawField(S);
    if (showHelp) drawHelp(S);
    if (nav.level === 'overlay' && !picker && !styler && !settings) nav.level = 'panels';
    if (nav.level !== 'panels' && nav.level !== 'overlay' && overlayOpen()) nav.level = 'panels';
    if (nav.level !== 'panels') navCurrent();
  }
  paint(S.render(keyboardDriving() ? { x: nav.px, y: nav.py } : hover));
  placeImages(S.images, st.booting ? Infinity : S.imagesFrom);
  const hh = hover && S.hitAt(hover.x, hover.y);
  const cur = hh ? (hh.cursor || (hh.quiet ? 'default' : 'pointer')) : 'default';
  if (scr.style.cursor !== cur) scr.style.cursor = cur;
  CRT.sync(S, keyboardDriving() ? { x: nav.px, y: nav.py } : hover);
}

let lastFrame = 0;
function loop(ts) {
  requestAnimationFrame(loop);          // schedule first: one bad frame must never freeze the screen
  if (dirty || ts - lastFrame > 125) {
    lastFrame = ts; dirty = false;
    try { frame(); } catch (e) { console.error('frame', e); }
  }
}

/* ══ KEYBOARD NAVIGATION ══
   Tab / Shift+Tab      change page
   ← ↑ ↓ →              move inside the focused panel — between its playlists, stories,
                        buttons, chart cells… it never jumps to another panel, and a list
                        scrolls when you reach its end
   Shift + ← ↑ ↓ →      move between panels (and from the top/bottom row into the bars)
   Enter / Space        press whatever is selected · Esc lets go of the selection
   It navigates the same hit regions the mouse uses, so everything clickable is reachable. */

const nav = {
  level: 'panels',        // panels | inside | top | bottom | overlay
  px: 0, py: 0,           // the selected point, in cells
  at: 0,                  // last keyboard navigation (vs. mouse) — decides whose highlight shows
};
let mouseAt = 0;

const hitCenter = (h) => ({ x: h.x + Math.floor(h.w / 2), y: h.y + Math.floor(h.h / 2) });
const within = (h, x, y) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h;
const keyboardDriving = () => nav.level !== 'panels' && nav.at >= mouseAt;

/** clickable targets for the current navigation scope */
function navTargets() {
  const hits = S.hits.filter((h) => !h.quiet);
  if (nav.level === 'overlay') return hits.filter((h) => h.i >= (S.overlayFrom || 0));
  if (nav.level === 'top') return hits.filter((h) => h.y === 0);
  if (nav.level === 'bottom') return hits.filter((h) => h.y === S.rows - 1 && h.i < (S.overlayFrom || Infinity));
  if (nav.level === 'inside') {
    const r = lastRects[focusedId()];
    if (!r) return [];
    return hits.filter((h) => { const c = hitCenter(h); return within(r, c.x, c.y) && h.i < (S.overlayFrom || Infinity); });
  }
  return [];
}

/** the target under the nav point, or the nearest one; snaps the point onto it */
function navCurrent(targets) {
  targets = targets || navTargets();
  if (!targets.length) return null;
  let best = null, bestD = Infinity;
  for (let i = targets.length - 1; i >= 0; i--) {
    const h = targets[i];
    if (within(h, nav.px, nav.py)) { best = h; break; }
    const c = hitCenter(h);
    const d = Math.abs(c.x - nav.px) + Math.abs(c.y - nav.py) * 2;
    if (d < bestD) { bestD = d; best = h; }
  }
  if (!within(best, nav.px, nav.py)) {
    const c = hitCenter(best);
    nav.px = c.x; nav.py = c.y;
  }
  return best;
}

/** first target when diving into a panel: the one nearest the edge you came from */
function navPickEdge(dir) {
  const t = navTargets();
  if (!t.length) return false;
  const key = {
    down: (h) => h.y * 1000 + h.x, up: (h) => -(h.y * 1000 + h.x),
    right: (h) => h.x * 1000 + h.y, left: (h) => -(h.x * 1000 + h.y),
  }[dir];
  const h = t.slice().sort((a, b) => key(a) - key(b))[0];
  const c = hitCenter(h);
  nav.px = c.x; nav.py = c.y;
  return true;
}

function navPick(first) {
  const t = navTargets();
  if (!t.length) return false;
  let h = first || t.slice().sort((a, b) => a.y - b.y || a.x - b.x)[0];
  // entering a panel: prefer its content over the [+] zoom button on the border
  if (!first && nav.level === 'inside') {
    const r = lastRects[focusedId()];
    const inner = t.filter((x) => x.y > r.y).sort((a, b) => a.y - b.y || a.x - b.x);
    if (inner.length) h = inner[0];
  }
  const c = hitCenter(h);
  nav.px = c.x; nav.py = c.y;
  return true;
}

/** move the selection one step; returns false if nothing lies that way */
/** move the selection one step. `band` keeps vertical moves inside the same column */
function navStep(dir, band) {
  const t = navTargets();
  const cur = navCurrent(t);
  if (!cur) return false;
  // charts, bars and heatmaps are one target made of cells: walk the cells first
  if (cur.cell) {
    const nx = nav.px + (dir === 'left' ? -1 : dir === 'right' ? 1 : 0);
    const ny = nav.py + (dir === 'up' ? -1 : dir === 'down' ? 1 : 0);
    if (within(cur, nx, ny)) { nav.px = nx; nav.py = ny; return true; }
  }
  const cc = { x: nav.px, y: nav.py };
  const hgap = (h) => Math.max(0, h.x - (cur.x + cur.w - 1), cur.x - (h.x + h.w - 1));
  const vgap = (h) => Math.max(0, h.y - (cur.y + cur.h - 1), cur.y - (h.y + h.h - 1));
  let best = null, bestS = Infinity;
  for (const h of t) {
    if (h === cur) continue;
    const c = hitCenter(h);
    let s = Infinity;
    if (dir === 'right' && h.x >= cur.x + cur.w) s = (h.x - cur.x - cur.w) + vgap(h) * 8 + Math.abs(c.y - cc.y) * 2;
    if (dir === 'left' && h.x + h.w <= cur.x) s = (cur.x - h.x - h.w) + vgap(h) * 8 + Math.abs(c.y - cc.y) * 2;
    if (dir === 'down' && h.y >= cur.y + cur.h) s = (h.y - cur.y - cur.h) * 3 + hgap(h) + Math.abs(c.x - cc.x) * 0.2;
    if (dir === 'up' && h.y + h.h <= cur.y) s = (cur.y - h.y - h.h) * 3 + hgap(h) + Math.abs(c.x - cc.x) * 0.2;
    if (band && (dir === 'up' || dir === 'down') && hgap(h) > 10) s = Infinity;
    if (s < bestS) { bestS = s; best = h; }
  }
  if (!best) return false;
  const c = hitCenter(best);
  // keep the column when stepping into a chart / heatmap
  nav.px = best.cell ? clamp(cc.x, best.x, best.x + best.w - 1) : c.x;
  nav.py = best.cell ? clamp(cc.y, best.y, best.y + best.h - 1) : c.y;
  return true;
}

/** arrows at the panel level: spatial move between panel rectangles */
function panelStep(dir) {
  const ids = pagePanels();
  const cur = lastRects[focusedId()];
  if (!cur) return;
  const single = Object.keys(lastRects).length <= 1;       // zoomed or narrow window
  if (single && (dir === 'left' || dir === 'right')) {
    const i = focus + (dir === 'right' ? 1 : -1);
    if (i >= 0 && i < ids.length) { setFocus(i); if (zoom) zoom = ids[i]; }
    return;
  }
  let best = -1, bestS = Infinity;
  ids.forEach((id, i) => {
    const r = lastRects[id];
    if (!r || i === focus) return;
    const ov = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
    const vOver = ov(r.y, r.y + r.h, cur.y, cur.y + cur.h), hOver = ov(r.x, r.x + r.w, cur.x, cur.x + cur.w);
    let s = Infinity;
    if (dir === 'right' && r.x >= cur.x + cur.w - 1 && vOver > 0) s = r.x - cur.x - vOver * 0.01;
    if (dir === 'left' && r.x + r.w <= cur.x + 1 && vOver > 0) s = cur.x - r.x - vOver * 0.01;
    if (dir === 'down' && r.y >= cur.y + cur.h - 1 && hOver > 0) s = r.y - cur.y - hOver * 0.01;
    if (dir === 'up' && r.y + r.h <= cur.y + 1 && hOver > 0) s = cur.y - r.y - hOver * 0.01;
    if (s < bestS) { bestS = s; best = i; }
  });
  if (best >= 0) return setFocus(best);
  if (dir === 'left' || dir === 'right') return;
  // off the top / bottom: into the tab bar or the status bar
  nav.level = dir === 'up' ? 'top' : 'bottom';
  const row = dir === 'up' ? 0 : S.rows - 1;
  const x = S.cells[row].findIndex((c) => c.cls === 'rev');
  nav.px = x >= 0 ? x + 1 : 0; nav.py = row;
  navCurrent();
}

function navPress() {
  const h = navCurrent();
  if (!h) return;
  const beforePage = pageIdx;
  h.fn(nav.px, nav.py);
  // a page tab / pane tab took us somewhere: go back to moving between panels
  if ((nav.level === 'top' || nav.level === 'bottom') && (pageIdx !== beforePage)) nav.level = 'panels';
}

/** handles arrows / Enter / Space / Esc for navigation. returns true if it used the key */
function navKey(k, e) {
  const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[k];
  if (!dir && k !== 'Enter' && k !== ' ' && k !== 'Escape') return false;
  nav.at = Date.now();

  if (nav.level === 'overlay') {
    if (dir) {
      const ov = picker || styler || settings;
      if (!navStep(dir) && ov && (dir === 'up' || dir === 'down')) ov.scroll = Math.max(0, ov.scroll + (dir === 'down' ? 1 : -1));
      return true;
    }
    if (k === 'Enter' || k === ' ') { navPress(); return true; }
    return false;                     // Esc: let the overlay close itself
  }

  if (nav.level === 'panels') {
    if (dir) {
      if (e.shiftKey) { panelStep(dir); return true; }        // shift = move between panels
      nav.level = 'inside';                                    // plain arrows go straight into the panel
      if (!navPickEdge(dir)) { nav.level = 'panels'; panelStep(dir); }
      return true;
    }
    if (k === 'Enter' || k === ' ') {
      nav.level = 'inside';
      if (!navPick()) { nav.level = 'panels'; say('nothing to press in this panel'); }
      return true;
    }
    return false;
  }

  if (nav.level === 'top' || nav.level === 'bottom') {
    if (k === 'Escape' || (dir === 'down' && nav.level === 'top') || (dir === 'up' && nav.level === 'bottom')) { nav.level = 'panels'; return true; }
    if (dir === 'left' || dir === 'right') { navStep(dir); return true; }
    if (k === 'Enter' || k === ' ') { navPress(); return true; }
    return dir === 'up' || dir === 'down';
  }

  // inside a panel
  if (k === 'Escape') { nav.level = 'panels'; return true; }
  if (k === 'Enter' || k === ' ') { navPress(); return true; }
  if (dir) {
    if (e.shiftKey) { nav.level = 'panels'; panelStep(dir); return true; }             // shift leaves the panel
    const vertical = dir === 'up' || dir === 'down';
    if (navStep(dir, vertical)) return true;              // stay in this column first
    const p = PANELS[focusedId()];
    if (vertical && p && p.wheel) { p.wheel(dir === 'down' ? 1 : -1); return true; }   // then scroll the list
    navStep(dir, false);                                  // finally the next column of the same panel
  }
  return true;
}

/* ══ INPUT ══ */
function typeInto(target, k, e) {
  // returns true if a printable key was consumed
  if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { target(k); return true; }
  return false;
}

kbd.addEventListener('keydown', (e) => {
  const k = e.key;
  const done = () => { e.preventDefault(); dirty = true; };

  if (mode === 'field') {
    if (k === 'Escape') { field = null; mode = 'normal'; return done(); }
    if (k === 'Enter') { submitField(); return done(); }
    if (k === 'Backspace') { field.value = field.value.slice(0, -1); return done(); }
    if (typeInto((c) => { field.value += c; }, k, e)) return done();
    return;
  }

  if (mode === 'rename') {
    const pg = pages[picker ? picker.page : pageIdx];
    if (k === 'Escape' || k === 'Enter') { mode = 'normal'; if (!pg.name) pg.name = 'PAGE'; saveLayout(); return done(); }
    if (k === 'Backspace') { pg.name = pg.name.slice(0, -1); return done(); }
    if (/^[\w .-]$/.test(k) && pg.name.length < 10) { pg.name += k.toUpperCase(); return done(); }
    return;
  }

  if (mode === 'insert') {
    if (k === 'Escape') { stopInsert(); return done(); }
    if (k === 'Backspace') {
      if (st.jcur > 0) { st.journal = st.journal.slice(0, st.jcur - 1) + st.journal.slice(st.jcur); st.jcur--; }
      queueSave(); return done();
    }
    if (k === 'Enter') { st.journal = st.journal.slice(0, st.jcur) + '\n' + st.journal.slice(st.jcur); st.jcur++; queueSave(); return done(); }
    if (k === 'ArrowLeft') { st.jcur = Math.max(0, st.jcur - 1); return done(); }
    if (k === 'ArrowRight') { st.jcur = Math.min(st.journal.length, st.jcur + 1); return done(); }
    if (typeInto((c) => { st.journal = st.journal.slice(0, st.jcur) + c + st.journal.slice(st.jcur); st.jcur++; queueSave(); }, k, e)) return done();
    return;
  }

  if (mode === 'prompt') {
    if (k === 'Escape') { mode = 'normal'; return done(); }
    if (k === 'Enter') { sendChat(); return done(); }
    if (k === 'Backspace') { st.chatIn = st.chatIn.slice(0, -1); return done(); }
    if (k === 'ArrowUp') {
      if (st.chatHi < st.chatHist.length - 1) { st.chatHi++; st.chatIn = st.chatHist[st.chatHist.length - 1 - st.chatHi]; }
      return done();
    }
    if (k === 'ArrowDown') {
      if (st.chatHi > 0) { st.chatHi--; st.chatIn = st.chatHist[st.chatHist.length - 1 - st.chatHi]; } else { st.chatHi = -1; st.chatIn = ''; }
      return done();
    }
    if (typeInto((c) => { st.chatIn += c; }, k, e)) return done();
    return;
  }

  // overlays
  if (showHelp) { if (k === 'Escape' || k === '?' || k === 'Enter') { showHelp = false; return done(); } return; }
  if (reader) {
    if (k === 'Escape' || k === 'Backspace') { closeReader(); return done(); }
    if (k === 'ArrowLeft') { readerStep(-1); return done(); }
    if (k === 'ArrowRight') { readerStep(1); return done(); }
    if (k === 'ArrowDown' || k === 'j') { reader.scroll++; return done(); }
    if (k === 'ArrowUp' || k === 'k') { reader.scroll = Math.max(0, reader.scroll - 1); return done(); }
    if (k === 'Enter' || k === 'o') { const it = readerItem(); if (it) openUrl(it.url); return done(); }
    if (k === 'd') { const it = readerItem(); if (it && it.discuss) openUrl(it.discuss); return done(); }
    if (k === 'y') { const it = readerItem(); if (it) copyText(it.url); return done(); }
    return;
  }
  if (styler) {
    if (nav.level !== 'overlay') { nav.level = 'overlay'; navPick(); }
    if (k === 'Enter' || k === ' ') { const h = navCurrent(); if (h) h.fn(nav.px, nav.py); closeStyles(true); return done(); }
    if (navKey(k, e)) return done();
    if (k === 'Escape') { closeStyles(false); return done(); }
    if (k >= '1' && k <= '9' || k === '0') { const st2 = BIG_STYLES[k === '0' ? 9 : +k - 1]; if (st2) { setBigStyle(st2.id); say('clock style: ' + st2.name); } return done(); }
    return;
  }
  if (settings) {
    if (nav.level !== 'overlay') { nav.level = 'overlay'; navPick(); }
    if (navKey(k, e)) return done();
    if (k === 'Escape' || k === ',') { closeSettings(); return done(); }
    if (k === 'j') { settings.scroll++; return done(); }
    if (k === 'k') { settings.scroll = Math.max(0, settings.scroll - 1); return done(); }
    return;
  }
  if (picker) {
    if (nav.level !== 'overlay') { nav.level = 'overlay'; navPick(); }
    if (navKey(k, e)) return done();
    if (k === 'Escape' || k === 'l' || k === 'L') { closePicker(); return done(); }
    if (k === 'j') { picker.scroll++; return done(); }
    if (k === 'k') { picker.scroll = Math.max(0, picker.scroll - 1); return done(); }
    if (k === 'r') { mode = 'rename'; return done(); }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (navKey(k, e)) return done();

  // normal mode
  if (k === '?') { toggleHelp(); return done(); }
  if (k === '[') { goPage(pageIdx - 1); return done(); }
  if (k === ']') { goPage(pageIdx + 1); return done(); }
  if (k >= '1' && k <= '9') { const i = +k - 1; if (i < pagePanels().length) { setFocus(i); if (zoom) zoom = pagePanels()[i]; } return done(); }
  if (k === 'Tab') { nav.level = 'panels'; goPage(pageIdx + (e.shiftKey ? -1 : 1)); return done(); }
  if (k === 'Escape' && zoom) { zoom = null; return done(); }
  if (k === 'z' || k === 'Z') { toggleZoom(); return done(); }
  if (k === 'l' || k === 'L') { openPicker(); return done(); }
  if (k === ',') { openSettings(); return done(); }
  if (k === 'c' || k === 'C') { CRT.toggle(); return done(); }
  if (k === 't' || k === 'T') { cycleLook(k === 'T' ? -1 : 1); return done(); }
  if (CRT.on && (k === '+' || k === '=')) { CRT.zoomBy(1); return done(); }
  if (CRT.on && k === '-') { CRT.zoomBy(-1); return done(); }
  if (k === 'r' || k === 'R') { reload(); return done(); }
  if (k === 'i' || k === 'I') { startInsert(); return done(); }
  if (k === '/') { startPrompt(); return done(); }

  const p = PANELS[focusedId()];
  if (p && p.key && p.key(k, e)) return done();
});

// paste into whichever input is active
kbd.addEventListener('paste', (e) => {
  const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
  if (!text) return;
  e.preventDefault();
  if (mode === 'field') field.value += text.replace(/[\r\n]+/g, ' ').trim();
  else if (mode === 'prompt') st.chatIn += text.replace(/\r/g, '');
  else if (mode === 'insert') { st.journal = st.journal.slice(0, st.jcur) + text.replace(/\r/g, '') + st.journal.slice(st.jcur); st.jcur += text.replace(/\r/g, '').length; queueSave(); }
  dirty = true;
});

// on a touchscreen, focusing the hidden key-capture input pops the virtual keyboard —
// only worth doing while a mode actually wants typed text (insert/prompt/field/rename)
const isTouch = matchMedia('(pointer: coarse)').matches;
const wantsTyping = () => mode !== 'normal';
const refocus = () => {
  if (isTouch && !wantsTyping()) { kbd.blur(); return; }
  if (document.activeElement !== kbd) kbd.focus({ preventScroll: true });
};

const paneAt = (cx, cy) => {
  const ids = pagePanels();
  return ids.findIndex((id) => {
    const r = lastRects[id];
    return r && cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h;
  });
};

// act on press, not 'click': a repaint between mousedown and mouseup would swallow clicks
function tapAt(cx, cy) {
  mouseAt = Date.now();
  if (nav.level !== 'overlay') nav.level = 'panels';
  const h = S.hitAt(cx, cy);
  if (!overlayOpen()) {
    const i = paneAt(cx, cy);
    if (i >= 0 && i !== focus) setFocus(i);
  }
  if (h) h.fn(cx, cy);
  dirty = true;
  refocus();
}
window.addEventListener('pointerdown', (e) => {
  // touch taps are handled on touchend (below), once we know it wasn't a scroll drag
  if (e.button !== 0 || st.booting || e.pointerType === 'touch') return;
  e.preventDefault();
  const { cx, cy } = cellAt(e);
  tapAt(cx, cy);
});
window.addEventListener('mousedown', (e) => e.preventDefault());

window.addEventListener('pointermove', (e) => {
  const { cx, cy } = cellAt(e);
  if (!hover || hover.x !== cx || hover.y !== cy) mouseAt = Date.now();
  hover = { x: cx, y: cy };
  const h = S.hitAt(cx, cy);
  const key = !h ? '' : h.quiet ? 'q' + h.i + (h.cursor || '') : h.cell ? `${h.i}:${cx}:${cy}` : String(h.i);
  if (key !== hoverKey) { hoverKey = key; dirty = true; }
});
document.documentElement.addEventListener('pointerleave', () => { hover = null; hoverKey = ''; dirty = true; });
window.addEventListener('blur', () => { hover = null; hoverKey = ''; dirty = true; });

let wheelAcc = 0;
window.addEventListener('wheel', (e) => {
  if (st.booting || showHelp || field) return;
  wheelAcc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  const steps = Math.trunc(wheelAcc / 40);
  if (!steps) return;
  wheelAcc -= steps * 40;
  if (picker) { picker.scroll = Math.max(0, picker.scroll + steps); dirty = true; return; }
  if (settings) { settings.scroll = Math.max(0, settings.scroll + steps); dirty = true; return; }
  if (reader) { reader.scroll = Math.max(0, reader.scroll + steps); dirty = true; return; }
  const { cx, cy } = cellAt(e);
  const id = pagePanels()[paneAt(cx, cy)];
  const p = PANELS[id];
  if (p && p.wheel) { p.wheel(steps); dirty = true; }
}, { passive: true });

window.addEventListener('focus', refocus);
setInterval(refocus, 1500);
window.addEventListener('resize', () => { fit(); dirty = true; });

// touch: a still finger is a tap (fires on lift); a mostly-vertical drag scrolls
// whatever pane it started over; a mostly-horizontal drag switches the focused panel
// (no keyboard needed to move between panels/pages on a phone)
let touchId = null, touchStartX = 0, touchStartY = 0, touchY = 0, touchAcc = 0, touchTarget = null, touchMoved = false, touchDir = null;
window.addEventListener('touchstart', (e) => {
  if (st.booting || e.touches.length !== 1) return;
  const t = e.touches[0];
  touchId = t.identifier; touchStartX = t.clientX; touchY = touchStartY = t.clientY; touchAcc = 0; touchMoved = false; touchDir = null;
  touchTarget = picker ? 'picker' : reader ? 'reader' : settings ? 'settings' : pagePanels()[paneAt(cellAt(t).cx, cellAt(t).cy)] || null;
}, { passive: true });
window.addEventListener('touchmove', (e) => {
  if (touchId == null) return;
  const t = [...e.touches].find((x) => x.identifier === touchId);
  if (!t) return;
  const dx = t.clientX - touchStartX, dy = t.clientY - touchStartY;
  if (!touchMoved && Math.hypot(dx, dy) > 10) { touchMoved = true; touchDir = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; }
  if (!touchMoved || touchDir === 'x') return;
  touchAcc += touchY - t.clientY;
  touchY = t.clientY;
  const steps = Math.trunc(touchAcc / CH);
  if (!steps) return;
  touchAcc -= steps * CH;
  if (touchTarget === 'picker') { picker.scroll = Math.max(0, picker.scroll + steps); dirty = true; }
  else if (touchTarget === 'settings') { if (settings) { settings.scroll = Math.max(0, settings.scroll + steps); dirty = true; } }
  else if (touchTarget === 'reader') { reader.scroll = Math.max(0, reader.scroll + steps); dirty = true; }
  else { const p = PANELS[touchTarget]; if (p && p.wheel) { p.wheel(steps); dirty = true; } }
}, { passive: true });
window.addEventListener('touchend', (e) => {
  if (touchId == null) return;
  const t = e.changedTouches[0];
  if (!touchMoved && !st.booting) {
    if (t) { const { cx, cy } = cellAt(t); tapAt(cx, cy); }
  } else if (touchDir === 'x' && t && !overlayOpen()) {
    const dx = t.clientX - touchStartX;
    if (Math.abs(dx) >= 60) {
      const ids = pagePanels();
      if (ids.length > 1) {
        const i = (focus + (dx < 0 ? 1 : -1) + ids.length) % ids.length;
        setFocus(i);
        if (zoom) zoom = ids[i];
        dirty = true;
      }
    }
  }
  touchId = null; touchTarget = null;
});

/* ══ START ══ */
(async function start() {
  setTheme(themeIdx);
  try { applyLayout(JSON.parse(localStorage.getItem('lifeos.layout'))); } catch {}
  await CRT.start();                     // sizes the grid, and the tube if it is on
  if (document.fonts) document.fonts.ready.then(() => { fit(); dirty = true; });
  requestAnimationFrame(loop);
  refocus();

  const serverLayout = api('/api/layout').then((l) => { if (l) applyLayout(l); }).catch(() => {});
  // warm up what the first page needs, plus the always-on panels
  const warm = serverLayout.then(() => Promise.allSettled(
    [...new Set([...pagePanels(), ...Object.keys(PANELS).filter((id) => PANELS[id].always), 'JOURNAL'])]
      .map((id) => new Promise((res) => { loadPanel(id); setTimeout(res, 1800); })),
  ));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (let i = 0; i <= BOOT_LINES.length; i++) {
    st.bootLine = i; dirty = true;
    await new Promise((r) => setTimeout(r, reduced ? 0 : (BOOT_LINES[i] || '').includes('OK') ? 80 : 35));
  }
  await Promise.race([warm, new Promise((r) => setTimeout(r, 2500))]);
  st.booting = false;
  st.chat.push({ role: 'sys', text: 'claude · read-only (no tools, no file access). press / to ask.' });
  pollVisible(true);
  dirty = true;
})();
