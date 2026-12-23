/* ══════════════════════════════════════════════════════════════
   LIFE.OS — a real TUI.   core: screen buffer, renderer, primitives

   Everything is drawn into a character buffer (cells[y][x] = {ch,cls})
   and rendered as text. Borders are box-drawing glyphs, charts are
   block glyphs, the album art is ASCII. Nothing is a DOM widget.
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* ── glyph sets ── */
const SPARK = ' ▁▂▃▄▅▆▇█';
const HEAT  = ['·', '░', '▒', '▓', '█'];
const PART  = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];   // sub-cell bar fill
const ASCII = ' .:-=+*#%@';                                // luminance ramp

const B = {
  s: { tl:'┌', tr:'┐', bl:'└', br:'┘', h:'─', v:'│', lt:'├', rt:'┤' },
  d: { tl:'╔', tr:'╗', bl:'╚', br:'╝', h:'═', v:'║', lt:'╠', rt:'╣' },
};

/* ── helpers ── */
const pad2 = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => {
  n = n || 0;
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return String(Math.round(n));
};
const mmss = (ms) => { const s = Math.floor((ms || 0) / 1000); return Math.floor(s / 60) + ':' + pad2(s % 60); };
const ago = (t) => {
  if (!t) return '';
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60);
  return h < 24 ? h + 'h' : Math.floor(h / 24) + 'd';
};
const api = async (p, o) => (await fetch(p, o)).json();
/** POST json to the local server (the x-lifeos header is required for writes) */
const post = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-LifeOS': '1' }, body: JSON.stringify(body || {}) });

/* glyphs the mono font lacks (⏮ ❚ ⇄ ↻ …) fall back to a wider font and shove the
   rest of the row sideways. Measure each glyph once; box the odd ones to one cell. */
const glyphFit = new Map();
let glyphCtx = null;
function glyphOk(c) {
  if (c.charCodeAt(0) < 0x80) return true;
  let ok = glyphFit.get(c);
  if (ok === undefined) {
    if (!glyphCtx) {
      const cs = getComputedStyle(document.getElementById('scr'));
      glyphCtx = document.createElement('canvas').getContext('2d');
      glyphCtx.font = `${cs.fontSize} ${cs.fontFamily}`;
    }
    ok = Math.abs(glyphCtx.measureText(c).width - glyphCtx.measureText('M').width) < 0.5;
    glyphFit.set(c, ok);
  }
  return ok;
}
const esc = (c) => c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' :
  glyphOk(c) ? c : `<i class="g">${c}</i>`;

/* ══ SCREEN ══ */
class Screen {
  constructor() { this.cols = 0; this.rows = 0; this.cells = []; this.hits = []; this.images = []; }

  /** reserve a cell rectangle for a dithered image (drawn on a canvas layer above the text) */
  image(x, y, w, h, src, opt) { if (w > 0 && h > 0 && src) this.images.push({ x, y, w, h, src, ...(opt || {}) }); }

  resize(cols, rows) {
    this.cols = cols; this.rows = rows;
    this.cells = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => ({ ch: ' ', cls: '' })));
  }

  clear() {
    for (let y = 0; y < this.rows; y++)
      for (let x = 0; x < this.cols; x++) { const c = this.cells[y][x]; c.ch = ' '; c.cls = ''; }
    this.hits = [];
    this.images = [];
  }

  put(x, y, ch, cls) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    if (typeof ch !== 'string' || !ch) {
      if (!Screen.warned) { Screen.warned = true; console.warn('bad glyph', ch, new Error().stack); }
      ch = ' ';
    }
    const c = this.cells[y][x];
    c.ch = ch; c.cls = cls || '';
  }

  /** write a string, clipped to `max` columns. returns columns consumed */
  text(x, y, str, cls, max) {
    str = String(str == null ? '' : str);
    const lim = max == null ? this.cols - x : Math.min(max, this.cols - x);
    let i = 0;
    for (const ch of str) {
      if (i >= lim) break;
      this.put(x + i, y, ch, cls);
      i++;
    }
    return i;
  }

  /** write a string truncated with an ellipsis if it doesn't fit */
  trunc(x, y, str, cls, max) {
    str = String(str == null ? '' : str);
    const chars = [...str];
    if (chars.length > max) str = chars.slice(0, Math.max(0, max - 1)).join('') + '…';
    return this.text(x, y, str, cls, max);
  }

  /** fade everything drawn so far — used behind modal overlays */
  dim() {
    for (let y = 0; y < this.rows; y++)
      for (let x = 0; x < this.cols; x++) { const c = this.cells[y][x]; c.cls = c.ch === ' ' ? '' : 'ghost'; }
  }

  fill(x, y, w, h, ch, cls) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, ch, cls);
  }

  box(r, title, focused) {
    const g = focused ? B.d : B.s;
    const bc = focused ? 'a' : 'd';
    const { x, y, w, h } = r;
    this.put(x, y, g.tl, bc); this.put(x + w - 1, y, g.tr, bc);
    this.put(x, y + h - 1, g.bl, bc); this.put(x + w - 1, y + h - 1, g.br, bc);
    for (let i = 1; i < w - 1; i++) { this.put(x + i, y, g.h, bc); this.put(x + i, y + h - 1, g.h, bc); }
    for (let j = 1; j < h - 1; j++) { this.put(x, y + j, g.v, bc); this.put(x + w - 1, y + j, g.v, bc); }
    if (title) {
      this.put(x + 2, y, ' ', bc);
      const n = this.text(x + 3, y, title, focused ? 'b' : 'a', w - 6);
      this.put(x + 3 + n, y, ' ', bc);
    }
  }

  /** register a clickable region (character coords). later regions win.
      opt.quiet  — no hover highlight / pointer (e.g. "click pane to focus")
      opt.cell   — highlight only the hovered cell (charts, heatmaps, bars)
      opt.cursor — css cursor to show while hovering */
  hit(x, y, w, h, fn, opt) {
    if (w <= 0 || h <= 0) return;
    this.hits.push({ x, y, w, h, fn, i: this.hits.length, ...(opt || {}) });
  }

  hitAt(cx, cy) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const r = this.hits[i];
      if (cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h) return r;
    }
    return null;
  }

  /** one html string per row. `hov` = hovered cell {x,y} or null */
  render(hov) {
    const { cols, rows } = this;
    if (!this.hmap || this.hmap.length !== cols * rows) this.hmap = new Int32Array(cols * rows);
    const map = this.hmap;
    map.fill(-1);
    for (const r of this.hits) {
      for (let y = Math.max(0, r.y); y < Math.min(rows, r.y + r.h); y++)
        for (let x = Math.max(0, r.x); x < Math.min(cols, r.x + r.w); x++) map[y * cols + x] = r.i;
    }
    const hh = hov && this.hitAt(hov.x, hov.y);
    const lit = hh && !hh.quiet ? hh : null;

    const out = [];
    for (let y = 0; y < rows; y++) {
      const row = this.cells[y];
      let html = '', run = '', cls = '', hid = -2, sx = 0, n = 0;
      const flush = () => {
        if (!n) return;
        html += cls || hid >= 0 ? `<span${cls ? ` class="${cls}"` : ''} data-x="${sx}" data-n="${n}">${run}</span>` : run;
      };
      for (let x = 0; x < cols; x++) {
        const c = row[x], h = map[y * cols + x];
        let k = c.cls;
        if (lit && h === lit.i && (!lit.cell || (x === hov.x && y === hov.y))) k = k ? k + ' hov' : 'hov';
        if (k !== cls || h !== hid) { flush(); run = ''; cls = k; hid = h; sx = x; n = 0; }
        run += esc(c.ch); n++;
      }
      flush();
      out.push(html);
    }
    return out;
  }
}

const S = new Screen();
const scr = document.getElementById('scr');
const kbd = document.getElementById('kbd');

/* ── cell metrics: measure the actual glyph box ── */
let CW = 8, CH = 17;
let PAD_X = 8, PAD_Y = 6;                // matches .scr padding (CRT mode sets its own)
function measure() {
  const p = document.createElement('div');
  p.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  p.textContent = '█'.repeat(100);
  scr.appendChild(p);
  const r = p.getBoundingClientRect();
  CW = r.width / 100;
  CH = r.height;
  p.remove();
  scr.style.setProperty('--cw', CW + 'px');
  scr.style.setProperty('--ch', CH + 'px');
  glyphFit.clear(); glyphCtx = null;      // font may have changed
  if (typeof boxCache !== 'undefined') boxCache.clear();
}

function fit() {
  if (CRT.on) {                          // the tube picks its own cell size and margins
    const m = CRT.metrics();
    measure();
    CW = m.cw; CH = m.ch; PAD_X = m.padX; PAD_Y = m.padY;
    scr.style.setProperty('--cw', CW + 'px');
    scr.style.setProperty('--ch', CH + 'px');
    scr.style.padding = `${PAD_Y}px ${PAD_X}px`;
    S.resize(m.cols, m.rows);
    rowEls = [];
    return;
  }
  PAD_X = 8; PAD_Y = 6; scr.style.padding = '';
  measure();
  const cols = Math.max(32, Math.floor((window.innerWidth - PAD_X * 2) / CW));
  const rows = Math.max(16, Math.floor((window.innerHeight - PAD_Y * 2) / CH));
  S.resize(cols, rows);
  rowEls = [];                           // force the row divs to be rebuilt
}

/* ── row-diffed painting: only rows whose markup changed touch the DOM,
      so hover and clicks aren't disturbed by the clock ticking elsewhere ── */
let rowEls = [], rowHtml = [];
function paint(lines) {
  if (rowEls.length !== lines.length) {
    scr.textContent = '';
    rowEls = lines.map((_, i) => {
      const d = document.createElement('div');
      d.className = 'row';
      d.dataset.r = i;
      d.style.height = CH + 'px';
      scr.appendChild(d);
      return d;
    });
    rowHtml = [];
  }
  for (let i = 0; i < lines.length; i++) {
    if (rowHtml[i] !== lines[i]) { rowEls[i].innerHTML = lines[i]; rowHtml[i] = lines[i]; }
  }
}

/** pointer event → character cell. Uses the span under the pointer when it can,
    so a wide fallback glyph earlier in the row doesn't skew the column. */
function cellAt(e) {
  const t = e.target instanceof Element ? e.target : null;
  const row = t && t.closest('.row');
  const span = t && t.closest('span[data-x]');
  const sr = scr.getBoundingClientRect();
  const cy = row ? +row.dataset.r : Math.floor((e.clientY - sr.top - PAD_Y) / CH);
  let cx;
  if (CRT.on) {                          // undo the glass curvature
    const p = CRT.bend(e.clientX, e.clientY);
    return { cx: Math.floor((p.x - PAD_X) / CW), cy: Math.floor((p.y - PAD_Y) / CH) };
  }
  if (span) {
    const b = span.getBoundingClientRect(), n = +span.dataset.n;
    cx = +span.dataset.x + clamp(Math.floor((e.clientX - b.left) / (b.width / n)), 0, n - 1);
  } else {
    cx = Math.floor((e.clientX - sr.left - PAD_X) / CW);
  }
  return { cx, cy };
}

/* ══ CHART PRIMITIVES ══ */

/** block sparkline across `w` cells */
function sparkline(s, x, y, w, values, cls) {
  if (!values.length) return;
  const step = values.length / w;
  const max = Math.max(...values, 1);
  for (let i = 0; i < w; i++) {
    const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step));
    let v = 0;
    for (let k = a; k < b && k < values.length; k++) v = Math.max(v, values[k]);
    const lvl = Math.round(v / max * 8);
    s.put(x + i, y, SPARK[clamp(lvl, 0, 8)], v === max ? 'a' : cls);
  }
}

/** multi-row block sparkline (taller = more resolution) */
function sparkArea(s, x, y, w, h, values, cls) {
  if (!values.length || h < 1) return;
  const step = values.length / w;
  const max = Math.max(...values, 1);
  for (let i = 0; i < w; i++) {
    const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step));
    let v = 0;
    for (let k = a; k < b && k < values.length; k++) v = Math.max(v, values[k]);
    const units = (v / max) * h * 8;            // eighths of a cell
    for (let r = 0; r < h; r++) {
      const rowUnits = clamp(units - (h - 1 - r) * 8, 0, 8);
      if (rowUnits <= 0) continue;
      const isTop = units - (h - 1 - r) * 8 <= 8;
      s.put(x + i, y + r, SPARK[Math.round(rowUnits)], isTop && v === max ? 'a' : cls);
    }
  }
}

/** horizontal bar with sub-cell precision */
function bar(s, x, y, w, frac, cls) {
  const units = clamp(frac || 0, 0, 1) * w * 8;
  let full = Math.floor(units / 8);
  let rem = Math.round(units % 8);
  if (rem === 8) { full++; rem = 0; }       // 7.6 eighths rounds to a whole cell
  for (let i = 0; i < w; i++) {
    if (i < full) s.put(x + i, y, '█', cls);
    else if (i === full && rem > 0) s.put(x + i, y, PART[rem], cls);
    else s.put(x + i, y, '·', 'dd');
  }
}

function copyText(text) {
  if (!navigator.clipboard) return say('clipboard unavailable');
  navigator.clipboard.writeText(text).then(() => say('copied message to clipboard'), () => say('copy failed'));
}

/* ── text wrapping / cursor mapping ── */
function wrap(str, w) {
  const out = [];
  for (const para of String(str).split('\n')) {
    if (!para) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(' ')) {
      if (!line.length) {
        line = word;
      } else if (line.length + 1 + word.length <= w) {
        line += ' ' + word;
      } else {
        out.push(line); line = word;
      }
      while (line.length > w) { out.push(line.slice(0, w)); line = line.slice(w); }
    }
    out.push(line);
  }
  return out;
}

/** where does character index `idx` land once wrapped to width w? */
function cursorRC(str, idx, w) {
  const before = str.slice(0, idx);
  const lines = wrap(before + ' ', w);
  for (let r = 0; r < lines.length; r++) {
    const c = lines[r].indexOf(' ');
    if (c >= 0) return { row: r, col: c };
  }
  return { row: Math.max(0, lines.length - 1), col: 0 };
}

/** inverse of cursorRC: the character index nearest a clicked (row, col) */
function indexAt(str, w, row, col) {
  let best = 0;
  for (let i = 0; i <= str.length; i++) {
    const rc = cursorRC(str, i, w);
    if (rc.row > row) break;
    if (rc.row < row || rc.col <= col) best = i;
  }
  return best;
}

const blinkOn = () => Math.floor(Date.now() / 530) % 2 === 0;

/* ══ PANEL REGISTRY ══
   panel(id, { title, blurb, draw(s, r, foc), src?, every?, load?, key?(k, e), wheel?(steps), w?, always? })
   - src/every: generic JSON poller → D[id]; `load` overrides it for custom loaders
   - w: relative width inside its row; always: keep polling even when not on screen */
const PANELS = {};
const D = {};                                     // panel id -> latest data
function panel(id, def) { PANELS[id] = { id, title: id, every: 30000, w: 1, ...def }; }

/* ══ MORE HELPERS ══ */
const dur = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h${pad2(m % 60)}` : `${Math.floor(h / 24)}d${h % 24}h`;
};
const bytes = (n) => {
  n = n || 0;
  const u = ['B', 'K', 'M', 'G', 'T'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)) + u[i];
};
const hhmm = (t, tz) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, ...(tz ? { timeZone: tz } : {}) });
const openUrl = (u) => { if (u) window.open(u, '_blank', 'noopener'); };

/** [label] button: draws + registers the hit, returns the width used (0 if it didn't fit) */
function button(s, x, y, label, fn, cls, maxX) {
  if (maxX != null && x + label.length > maxX) return 0;
  s.text(x, y, label, cls == null ? 'a' : cls, label.length);
  s.hit(x, y, label.length, 1, fn);
  return label.length;
}

/** a right-aligned run of buttons ending at xr; returns the x where it starts */
function buttonsRight(s, xr, y, list) {
  let x = xr;
  for (let i = list.length - 1; i >= 0; i--) {
    const [label, fn, cls] = list[i];
    x -= label.length;
    button(s, x, y, label, fn, cls);
    x -= 1;
  }
  return x + 1;
}

/** traffic-light class for a 0–100 fraction of a limit */
const levelCls = (pct) => pct >= 90 ? 'e' : pct >= 70 ? 'w' : 'a';

/* ══ BIG NUMBERS ══
   The clock, temperature and coding-time headline share one style, picked in the
   style chooser (C). Canvas styles paint real pixels on the graphics layer; text
   styles draw into the character grid. */

const CLS_VAR = { a: '--acc', b: '--bright', d: '--dim', a2: '--acc2', w: '--warn', e: '--bad' };

const DOTS = {
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['01110', '10001', '00001', '00110', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
  '°': ['010', '101', '010', '000', '000', '000', '000'],
  '-': ['0000', '0000', '0000', '1111', '0000', '0000', '0000'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
};

/** a 5×7 bitmap style; `cell(ctx, x, y, size)` paints one lit pixel */
function bitmapStyle(id, name, cell) {
  const dotOf = (hPx) => Math.floor(hPx / 7);
  return {
    id, name, rows: 5,
    measure: (str, hPx) => ([...str].reduce((n, ch) => n + (DOTS[ch] || DOTS[' '])[0].length + 1, 0) - 1) * dotOf(hPx),
    paint(ctx, str, wPx, hPx, color) {
      const dot = dotOf(hPx);
      const top = Math.floor((hPx - 7 * dot) / 2);
      ctx.fillStyle = color; ctx.strokeStyle = color;
      let cx = 0;
      for (const ch of str) {
        const g = DOTS[ch] || DOTS[' '];
        for (let r = 0; r < 7; r++) for (let c = 0; c < g[r].length; c++) if (g[r][c] === '1') cell(ctx, cx + c * dot, top + r * dot, dot);
        cx += (g[0].length + 1) * dot;
      }
    },
  };
}

/* seven-segment LCD: rounded strokes, faint unlit segments */
const SEG = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g' };
const segStyle = {
  id: 'segments', name: '7-segment LCD', rows: 5,
  widthOf(ch, h) { return ch === ':' ? h * 0.22 : ch === '°' ? h * 0.3 : ch === ' ' ? h * 0.25 : h * 0.5; },
  measure(str, hPx) { const h = hPx * 0.9; return [...str].reduce((n, ch) => n + this.widthOf(ch, h) + h * 0.14, 0) - h * 0.14; },
  paint(ctx, str, wPx, hPx, color) {
    const h = hPx * 0.9, t = h * 0.085, top = (hPx - h) / 2;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = t;
    let x = 0;
    for (const ch of str) {
      const w = this.widthOf(ch, h);
      if (SEG[ch] || ch === '8') {
        const L = x + t / 2, R = x + w - t / 2, T = top + t / 2, M = top + h / 2, B = top + h - t / 2, gap = t * 0.9;
        const segs = {
          a: [L + gap, T, R - gap, T], g: [L + gap, M, R - gap, M], d: [L + gap, B, R - gap, B],
          f: [L, T + gap, L, M - gap], b: [R, T + gap, R, M - gap], e: [L, M + gap, L, B - gap], c: [R, M + gap, R, B - gap],
        };
        for (const [k, [x1, y1, x2, y2]] of Object.entries(segs)) {
          ctx.globalAlpha = SEG[ch].includes(k) ? 1 : 0.08;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (ch === ':') {
        for (const fy of [0.32, 0.68]) { ctx.beginPath(); ctx.arc(x + w / 2, top + h * fy, t * 0.7, 0, Math.PI * 2); ctx.fill(); }
      } else if (ch === '°') {
        ctx.beginPath(); ctx.arc(x + w / 2, top + h * 0.16, h * 0.1, 0, Math.PI * 2); ctx.stroke();
      }
      x += w + h * 0.14;
    }
  },
};

/* real fonts, drawn big on canvas.
   Italic and serif glyphs spill past the plain text metrics, so every string is
   measured by its real ink box and the size is fitted to the row height. */
let measureCtx = null;
const boxCache = new Map();

function fontStyle(id, name, font) {
  const specAt = (px) => font.replace('SIZE', px + 'px');
  /** the ink box of `str` at a size that fits `hPx` tall, with a little breathing room */
  function box(str, hPx) {
    const key = `${id}|${str}|${hPx}`;
    const hit = boxCache.get(key);
    if (hit) return hit;
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    const measure = (px) => {
      measureCtx.font = specAt(px);
      const m = measureCtx.measureText(str);
      const asc = m.actualBoundingBoxAscent || px * 0.72, desc = m.actualBoundingBoxDescent || px * 0.2;
      const left = m.actualBoundingBoxLeft || 0, right = m.actualBoundingBoxRight != null ? m.actualBoundingBoxRight : m.width;
      return { asc, desc, left, right, ink: asc + desc };
    };
    let size = Math.max(6, Math.round(hPx * 1.15));
    let m = measure(size);
    if (m.ink > 0) {                                  // scale so the ink fits the rows
      size = Math.max(6, Math.floor(size * (hPx * 0.86) / m.ink));
      m = measure(size);
    }
    const pad = Math.ceil(size * 0.06);
    const val = { size, ...m, pad, w: Math.ceil(m.left + m.right + pad * 2) };
    boxCache.set(key, val);
    if (boxCache.size > 400) boxCache.delete(boxCache.keys().next().value);
    return val;
  }
  const drawInto = (ctx, str, hPx, fill) => {
    const bx = box(str, hPx);
    ctx.font = specAt(bx.size);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = fill;
    ctx.fillText(str, bx.left + bx.pad, (hPx + bx.asc - bx.desc) / 2);
  };
  return {
    id, name, rows: 5, box, drawInto, specAt,
    measure: (str, hPx) => box(str, hPx).w,
    paint(ctx, str, wPx, hPx, color) { drawInto(ctx, str, hPx, color); },
  };
}

/* the font drawn big, then dithered through the same shader as the album art */
const ditherBase = fontStyle('dither', 'Dithered', '800 SIZE "Segoe UI", system-ui, sans-serif');
const ditherStyle = {
  ...ditherBase,
  paint(ctx, str, wPx, hPx) {
    const src = document.createElement('canvas');
    src.width = Math.max(1, Math.round(wPx)); src.height = Math.max(1, Math.round(hPx));
    const sc = src.getContext('2d');
    sc.fillStyle = '#000'; sc.fillRect(0, 0, src.width, src.height);
    // a soft vertical gradient gives the dither something to chew on
    const grad = sc.createLinearGradient(0, 0, 0, hPx);
    grad.addColorStop(0, '#fff'); grad.addColorStop(1, '#6a6a6a');
    ditherBase.drawInto(sc, str, hPx, grad);
    const d = ditherCanvas(src, wPx, hPx, inkCache || themeInk());
    if (!d) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(d, 0, 0, wPx, hPx);
  },
};

/* text styles: the original half-block digits, and plain spaced-out text */
const FONT3 = {
  '0': ['###', '#.#', '#.#', '#.#', '###'], '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'], '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'], '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'], '9': ['###', '#.#', '###', '..#', '###'],
  ':': ['.', '#', '.', '#', '.'], ' ': ['.', '.', '.', '.', '.'], '-': ['...', '...', '###', '...', '...'],
  '°': ['##', '##', '..', '..', '..'],
};
const blockStyle = {
  id: 'blocks', name: 'Original blocks', rows: 3, text: true,
  width: (str) => [...str].reduce((n, ch) => n + (FONT3[ch] || FONT3[' '])[0].length + 1, 0) - 1,
  draw(s, x, y, str, cls) {
    let cx = x;
    for (const ch of str) {
      const g = FONT3[ch] || FONT3[' '];
      for (let row = 0; row < 3; row++) for (let i = 0; i < g[0].length; i++) {
        const t = g[row * 2] && g[row * 2][i] === '#', b = g[row * 2 + 1] && g[row * 2 + 1][i] === '#';
        const glyph = t && b ? '█' : t ? '▀' : b ? '▄' : null;
        if (glyph) s.put(cx + i, y + row, glyph, cls);
      }
      cx += g[0].length + 1;
    }
  },
};
const plainStyle = {
  id: 'plain', name: 'Plain text', rows: 1, text: true,
  width: (str) => [...str].length * 2 - 1,
  draw(s, x, y, str, cls) { s.text(x, y, [...str].join(' '), cls); },
};

const BIG_STYLES = [
  bitmapStyle('dots', 'Dot matrix', (ctx, x, y, d) => { const z = d * 0.72, o = (d - z) / 2; ctx.beginPath(); ctx.roundRect(x + o, y + o, z, z, z * 0.4); ctx.fill(); }),
  bitmapStyle('pixels', 'Solid pixels', (ctx, x, y, d) => ctx.fillRect(x, y, d, d)),
  bitmapStyle('hollow', 'Hollow pixels', (ctx, x, y, d) => { ctx.lineWidth = Math.max(1, d * 0.16); const i = d * 0.18; ctx.strokeRect(x + i, y + i, d - 2 * i, d - 2 * i); }),
  segStyle,
  blockStyle,
  fontStyle('light', 'Thin modern', '200 SIZE "Segoe UI", system-ui, sans-serif'),
  fontStyle('mono', 'Mono', '300 SIZE "Cascadia Mono", Consolas, monospace'),
  fontStyle('serif', 'Serif', 'italic 400 SIZE Georgia, "Times New Roman", serif'),
  ditherStyle,
  plainStyle,
];
let bigStyleId = 'dots';
try { bigStyleId = localStorage.getItem('lifeos.bigstyle') || 'dots'; } catch {}
const bigStyle = (id) => BIG_STYLES.find((b) => b.id === (id || bigStyleId)) || BIG_STYLES[0];
const bigRows = (id) => bigStyle(id).rows;
function setBigStyle(id) {
  bigStyleId = id;
  try { localStorage.setItem('lifeos.bigstyle', id); } catch {}
}

/** width in columns of `str` in a big style */
function bigWidth(str, id, rows) {
  const st = bigStyle(id);
  if (st.text) return st.width(str);
  return Math.ceil(st.measure(str, (rows || st.rows) * CH) / CW);
}

/** draw `str` in the current (or given) big style; returns width in columns */
function bigText(s, x, y, str, cls, id, opt) {
  const st = bigStyle(id);
  if (st.text) { st.draw(s, x, y, str, cls); return st.width(str); }
  const rows = st.rows, w = bigWidth(str, st.id);
  s.image(x, y, w, rows, 'paint', {
    key: `${st.id}|${cls}|${str}${opt && opt.tag ? '|' + opt.tag : ''}`, cls,
    paint: (ctx, wPx, hPx, color) => st.paint(ctx, str, wPx, hPx, color),
  });
  return w;
}

/* weather: WMO code → label + a 5×13 ascii picture */
function wmo(code) {
  if (code === 0) return 'clear';
  if (code <= 2) return 'partly cloudy';
  if (code === 3) return 'overcast';
  if (code <= 48) return 'fog';
  if (code <= 57) return 'drizzle';
  if (code <= 67) return 'rain';
  if (code <= 77) return 'snow';
  if (code <= 82) return 'showers';
  if (code <= 86) return 'snow showers';
  return 'thunderstorm';
}
/* 12×5 pictures. String.raw so the backslashes in the sun rays survive as backslashes. */
const WX_ART = Object.fromEntries(Object.entries({
  sun:    String.raw`   \   /    |    .-.     | - (   ) -  |    '-'     |   /   \    `,
  moon:   String.raw`    .--.    |   (    ).  |   (     )  |    '--'    |            `,
  partly: String.raw`   \  /     | _ /"".-.   |   \_(   ). |   /(___(__)|            `,
  cloud:  String.raw`            |    .--.    | .-(    ).  |(___.__)__) |            `,
  fog:    String.raw`            | _ - _ - _  |  _ - _ - _ | _ - _ - _  |            `,
  rain:   String.raw`    .-.     |   (   ).   |  (___(__)  |   ' ' ' '  |  ' ' ' '   `,
  storm:  String.raw`    .-.     |   (   ).   |  (___(__)  |   /_ /_    |    /  /    `,
  snow:   String.raw`    .-.     |   (   ).   |  (___(__)  |   *  *  *  |  *  *  *   `,
}).map(([k, v]) => [k, v.split('|')]));
function wxArt(code, day) {
  if (code === 0) return day ? WX_ART.sun : WX_ART.moon;
  if (code <= 2) return WX_ART.partly;
  if (code === 3) return WX_ART.cloud;
  if (code <= 48) return WX_ART.fog;
  if (code <= 67 || (code >= 80 && code <= 82)) return WX_ART.rain;
  if (code <= 77 || code === 85 || code === 86) return WX_ART.snow;
  return WX_ART.storm;
}

/** a list that scrolls: returns {start, count}; draws a thumb on the right border */
function scrollList(s, r, y, avail, total, perItem, state, key) {
  const visible = Math.max(1, Math.floor(avail / perItem));
  state[key] = clamp(state[key] || 0, 0, Math.max(0, total - visible));
  if (total > visible) {
    const frac = state[key] / Math.max(1, total - visible);
    s.put(r.x + r.w - 1, y + Math.round(frac * (avail - 1)), '█', 'a');
  }
  return { start: state[key], count: visible };
}

/** recent history, one cell per sample, newest at the right edge */
function histline(s, x, y, w, values, cls) {
  const v = values.slice(-w);
  const max = Math.max(...v, 1);
  const off = w - v.length;
  v.forEach((n, i) => s.put(x + off + i, y, SPARK[clamp(Math.round(n / max * 8), 1, 8)], cls));
}

/* ══ DITHERED IMAGES ══
   A CPU port of cyberspace.online's raster shader: pixelate → luminance → contrast →
   8×8 Bayer threshold (with a touch of noise) blended with a 2-bit quantize → a two-tone
   ramp between the theme's background and ink. Drawn on real pixels, not characters. */

const DITHER = { dot: 2, amount: 0.75, bitDepth: 2, contrast: 1.1 };
const BAYER8 = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => v / 64);

const imgSrc = new Map();      // src -> HTMLImageElement | 'error'
const gfxCache = new Map();    // key -> canvas
const gfx = document.getElementById('gfx');

function hexRGB(h) {
  h = h.trim();
  if (h.length === 4) h = '#' + [...h.slice(1)].map((c) => c + c).join('');
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function themeInk() {
  const cs = getComputedStyle(document.documentElement);
  let bg = hexRGB(cs.getPropertyValue('--bg') || '#000');
  let fg = hexRGB(cs.getPropertyValue('--img') || cs.getPropertyValue('--bright') || '#fff');
  // light themes: keep dark areas dark (ink on paper) instead of printing a negative
  const lum = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
  return lum(bg) > lum(fg) ? { lo: fg, hi: bg } : { lo: bg, hi: fg };
}

/** render `img` cover-cropped into a w×h (css px) dithered canvas */
function ditherCanvas(img, wPx, hPx, ink) {
  const dot = DITHER.dot;
  const cw = Math.max(1, Math.round(wPx / dot)), ch = Math.max(1, Math.round(hPx / dot));
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height;
  const ir = nw / nh, tr = cw / ch;
  let sw = nw, sh = nh, sx = 0, sy = 0;
  if (ir > tr) { sw = sh * tr; sx = (nw - sw) / 2; } else { sh = sw / tr; sy = (nh - sh) / 2; }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
  let data;
  try { data = ctx.getImageData(0, 0, cw, ch); } catch { return null; }
  const p = data.data;
  const levels = Math.pow(2, DITHER.bitDepth), amt = DITHER.amount;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      let g = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) / 255;
      g = clamp((g - 0.5) * DITHER.contrast + 0.5, 0, 1);
      const noise = (Math.abs(Math.sin(x * 12.9898 * 0.01 + y * 78.233 * 0.01) * 43758.5453) % 1) * 0.1;
      const bayer = BAYER8[(y % 8) * 8 + (x % 8)] * 0.7 + noise * 0.3;
      const threshold = 0.5 + (bayer - 0.5) * amt;
      const dithered = g >= threshold ? 1 : 0;
      const quant = Math.floor(g * levels) / levels;
      const f = quant + (dithered - quant) * amt;
      p[i] = ink.lo[0] + (ink.hi[0] - ink.lo[0]) * f;
      p[i + 1] = ink.lo[1] + (ink.hi[1] - ink.lo[1]) * f;
      p[i + 2] = ink.lo[2] + (ink.hi[2] - ink.lo[2]) * f;
      p[i + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  cv.className = 'dither';
  return cv;
}

let inkCache = null, inkTheme = '';
/** position (and lazily render) canvases for this frame's image regions */
/** fadeBefore: images with an index below this sit behind an open overlay and are hidden */
function placeImages(list, fadeBefore = Infinity) {
  const theme = document.documentElement.dataset.theme || '';
  if (theme !== inkTheme) { inkTheme = theme; inkCache = themeInk(); }
  const sr = scr.getBoundingClientRect();
  const used = new Set();
  const slots = new Map();     // the same picture can appear twice (two playlists, one cover)
  list.forEach((im, idx) => {
    const row = rowEls[im.y];
    if (!row) return;
    const wPx = Math.round(im.w * CW), hPx = Math.round(im.h * CH);
    const base = im.paint ? `paint|${im.key}|${wPx}x${hPx}|${theme}` : `${im.src}|${wPx}x${hPx}|${theme}|${DITHER.dot}`;
    const slot = slots.get(base) || 0;
    slots.set(base, slot + 1);
    const key = slot ? `${base}#${slot}` : base;
    let cv = gfxCache.get(key);
    if (!cv && im.paint) {
      // vector-ish drawing at device resolution, so it stays crisp
      const dpr = window.devicePixelRatio || 1;
      cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(wPx * dpr)); cv.height = Math.max(1, Math.round(hPx * dpr));
      const ctx = cv.getContext('2d');
      ctx.scale(dpr, dpr);
      const color = getComputedStyle(document.documentElement).getPropertyValue(CLS_VAR[im.cls] || '--fg').trim() || '#fff';
      im.paint(ctx, wPx, hPx, color);
      cv.className = 'painted';
      gfxCache.set(key, cv);
      if (gfxCache.size > 32) { const k = gfxCache.keys().next().value; gfxCache.get(k).remove(); gfxCache.delete(k); }
    }
    if (!cv) {
      const img = imgSrc.get(im.src);
      if (!img) {
        const el = new Image();
        imgSrc.set(im.src, el);
        el.onload = () => { dirty = true; };
        el.onerror = () => imgSrc.set(im.src, 'error');
        el.src = im.src;
        return;
      }
      if (img === 'error' || !img.complete || !img.naturalWidth) return;
      cv = ditherCanvas(img, wPx, hPx, inkCache);
      if (!cv) return;
      gfxCache.set(key, cv);
      if (gfxCache.size > 80) { const k = gfxCache.keys().next().value; gfxCache.get(k).remove(); gfxCache.delete(k); }
    }
    used.add(cv);
    if (cv.parentNode !== gfx) gfx.appendChild(cv);
    const rr = row.getBoundingClientRect();
    const st = cv.style;
    const left = Math.round(sr.left + PAD_X + im.x * CW) + 'px', top = Math.round(rr.top) + 'px';
    if (st.left !== left) st.left = left;
    if (st.top !== top) st.top = top;
    if (st.width !== wPx + 'px') { st.width = wPx + 'px'; st.height = hPx + 'px'; }
    cv.hidden = fadeBefore !== Infinity && idx < fadeBefore;   // images behind an overlay would bleed through it
  });
  for (const cv of gfx.children) if (!used.has(cv)) cv.hidden = true;
}
