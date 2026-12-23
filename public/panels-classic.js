/* LIFE.OS — the original panels: music, usage, github, journal, feed, claude */
'use strict';


function drawMusic(s, r, foc) {
  s.box(r, 'NOW PLAYING', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  const d = st.sp;

  if (d.state === 'unconfigured') {
    s.text(x, y + 1, 'spotify not linked yet', 'w', W);
    wrap('needs a free spotify developer app (2 min) and Premium — guide: docs/connect/spotify.md', W)
      .slice(0, 3).forEach((ln, i) => s.text(x, y + 3 + i, ln, 'd', W));
    button(s, x, y + 7, '[ set up spotify ]', () => askSetting('spotify_client_id', 'SPOTIFY CLIENT ID',
      ['developer.spotify.com/dashboard → create app → copy its client id', `redirect uri: http://127.0.0.1:${location.port || 7777}/callback`],
      { panel: 'MUSIC' }), 'a');
    return;
  }
  if (d.state === 'blocked') {
    s.text(x, y + 1, d.reason === 'premium_required' ? 'SPOTIFY API BLOCKED' : 'SPOTIFY REFUSED (403)', 'e', W);
    wrap(d.reason === 'premium_required'
      ? 'Spotify requires the developer app owner to have Premium before the Web API returns anything — including now-playing.'
      : d.message, W).slice(0, Math.max(0, r.h - 5)).forEach((ln, i) => s.text(x, y + 3 + i, ln, 'd', W));
    return;
  }
  if (d.state === 'logged_out') {
    s.text(x, y + 1, 'not linked', 'd', W);
    const label = '[ connect spotify ]';
    s.text(x, y + 3, label, 'a', W);
    s.hit(x, y + 3, label.length, 1, () => { location.href = '/api/spotify/login'; });
    return;
  }
  if (d.state === 'idle' || d.state === 'loading') {
    s.text(x, y + 1, d.state === 'loading' ? 'connecting…' : 'nothing playing', 'd', W);
    if (d.state === 'idle') {
      const lbl = '[▶ resume]';
      s.text(x + W - lbl.length, y + 1, lbl, 'a', lbl.length);
      s.hit(x + W - lbl.length, y + 1, lbl.length, 1, () => ctl('play'));
    }
    const last = d.recent && d.recent[0];
    const bottom = r.y + r.h - 2;
    if (last && y + 3 <= bottom) {
      let artH = clamp(r.h - 9, 4, 15);
      let artW = Math.round(artH * CH / CW);
      const maxW = Math.floor(W * 0.46);
      if (artW > maxW) { artW = maxW; artH = Math.max(1, Math.round(artW * CW / CH)); }
      let mx = x, mW = W;
      if (last.art && r.h > artH + 6 && W > 34 && y + 3 + artH <= bottom) {
        s.image(x, y + 3, artW, artH, '/api/art?u=' + encodeURIComponent(last.art));
        s.hit(x, y + 3, artW, artH, () => openUrl(last.url), { quiet: true, cursor: last.url ? 'pointer' : 'default' });
        mx = x + artW + 2; mW = W - artW - 2;
      }
      let ty = y + 3;
      s.text(mx, ty, 'LAST PLAYED', 'd', mW); ty++;
      if (ty <= bottom) { const tw = s.trunc(mx, ty, last.name, 'b', mW); if (last.url) s.hit(mx, ty, tw, 1, () => openUrl(last.url)); ty++; }
      if (ty <= bottom) { s.trunc(mx, ty, last.artist || '', '', mW); ty++; }
      if (last.album && ty <= bottom) { s.trunc(mx, ty, last.album, 'd', mW); ty++; }
      if (last.at && ty <= bottom) { s.trunc(mx, ty, ago(Date.parse(last.at)) + ' ago', 'dd', mW); }
    }
    return;
  }

  const playing = d.state === 'playing';
  const toggle = () => ctl(playing ? 'pause' : 'play');

  // ── dithered album art (a square in pixels, so rows × CH ≈ cols × CW) + metadata beside it
  let artH = clamp(r.h - 9, 6, 15);
  let artW = Math.round(artH * CH / CW);
  const maxW = Math.floor(W * 0.46);
  if (artW > maxW) { artW = maxW; artH = Math.max(1, Math.round(artW * CW / CH)); }
  let mx = x, mW = W;
  if (d.art && r.h > artH + 5 && W > 34) {
    s.image(x, y + 1, artW, artH, '/api/art?u=' + encodeURIComponent(d.art));
    s.hit(x, y + 1, artW, artH, toggle, { quiet: true, cursor: 'pointer' });
    mx = x + artW + 2; mW = W - artW - 2;
  }

  const tw = s.trunc(mx, y + 1, d.track || '—', 'b', mW);
  if (d.url) s.hit(mx, y + 1, tw, 1, () => window.open(d.url, '_blank', 'noopener'));
  s.trunc(mx, y + 2, d.artist || '', '', mW);
  s.trunc(mx, y + 3, d.album || '', 'd', mW);
  const sw = s.text(mx, y + 5, playing ? '▶ PLAYING' : '❚❚ PAUSED', 'a', mW);
  s.hit(mx, y + 5, sw, 1, toggle);
  if (d.device) s.trunc(mx, y + 6, '⤷ ' + d.device, 'd', mW);

  // ── progress
  y = r.y + Math.max((mx !== x ? artH + 3 : 0), 8);
  if (y + 4 < r.y + r.h) {
    const cur = mmss(st.localProgress || d.progress), dur = mmss(d.duration);
    s.text(x, y, cur, 'd', 6);
    const bw = W - cur.length - dur.length - 2;
    bar(s, x + cur.length + 1, y, bw, d.duration ? (st.localProgress || d.progress) / d.duration : 0, 'a');
    s.text(x + cur.length + 1 + bw + 1, y, dur, 'd', 6);
    s.hit(x + cur.length + 1, y, bw, 1, (cx) => {
      const f = (cx - (x + cur.length + 1) + 0.5) / bw;
      ctl('seek', Math.round(f * d.duration));
    }, { cell: true });

    // ── transport
    y += 2;
    let bx = x;
    const btn = (label, fn, cls) => {
      if (bx + label.length > x + W) return;
      s.text(bx, y, label, cls || '', label.length);
      s.hit(bx, y, label.length, 1, fn);
      bx += label.length + 1;
    };
    btn('[⏮]', () => ctl('prev'));
    btn(playing ? '[❚❚]' : '[▶]', toggle, 'a');
    btn('[⏭]', () => ctl('next'));
    btn(d.shuffle ? '[⇄ on]' : '[⇄ off]', () => ctl('shuffle', !d.shuffle), d.shuffle ? 'a' : 'd');
    const REP = { off: '[↻ off]', context: '[↻ all]', track: '[↻ one]' };
    const NEXT_REP = { off: 'context', context: 'track', track: 'off' };
    const rep = REP[d.repeat] ? d.repeat : 'off';
    btn(REP[rep], () => ctl('repeat', NEXT_REP[rep]), rep === 'off' ? 'd' : 'a');

    // ── volume: [-] bar [+], the bar itself is clickable
    if (d.volume != null && y + 2 < r.y + r.h - 1) {
      y += 2;
      const v = d.volume;
      s.text(x, y, 'VOL', 'd', 3);
      s.text(x + 4, y, '[-]', '', 3);
      s.hit(x + 4, y, 3, 1, () => ctl('volume', clamp(v - 10, 0, 100)));
      const vx = x + 8, vw = Math.max(4, W - 18);
      bar(s, vx, y, vw, v / 100, 'h3');
      s.hit(vx, y, vw, 1, (cx) => ctl('volume', clamp(Math.round((cx - vx + 1) / vw * 100), 0, 100)), { cell: true });
      s.text(vx + vw + 1, y, '[+]', '', 3);
      s.hit(vx + vw + 1, y, 3, 1, () => ctl('volume', clamp(v + 10, 0, 100)));
      s.text(vx + vw + 5, y, String(v).padStart(3) + '%', 'd', 4);
    }

    // ── real audio features, as a mini bar block
    y += 2;
    const f = d.features;
    if (f && y + 3 < r.y + r.h) {
      const rows = [
        ['ENERGY', f.energy], ['DANCE', f.danceability], ['MOOD', f.valence],
      ];
      rows.forEach(([label, v], i) => {
        if (y + i >= r.y + r.h - 1) return;
        s.text(x, y + i, label.padEnd(7), 'd', W);
        bar(s, x + 7, y + i, Math.max(4, W - 14), v || 0, 'h3');
        s.text(x + W - 5, y + i, String(Math.round((v || 0) * 100)).padStart(3) + '%', 'd', 5);
      });
      if (f.tempo && y + 3 < r.y + r.h - 1) s.text(x, y + 3, `${Math.round(f.tempo)} BPM`, 'a2', W);
    }
  }
  if (st.spNote) {
    const nw = s.trunc(x, r.y + r.h - 2, st.spNote + '  [x]', 'w', W);
    s.hit(x, r.y + r.h - 2, nw, 1, () => { st.spNote = ''; });
  }
}

function drawUsage(s, r, foc) {
  s.box(r, 'AI USAGE', foc);
  if (!st.usage) { s.text(r.x + 2, r.y + 2, 'parsing transcripts…', 'd', r.w - 4); return; }
  const x = r.x + 2, W = r.w - 4;
  const c = st.usage.claude, t = c.totals;
  const grand = t.in + t.out + t.cacheRead + t.cacheWrite;
  let y = r.y + 1;

  // headline figures
  const q = Math.floor(W / 4);
  const stat = (lx, label, val, detail) => {
    s.text(lx, y, label, 'd', 14);
    s.text(lx, y + 1, val, 'b', 14);
    s.hit(lx, y, Math.min(q - 1, 14), 2, () => say(detail));
  };
  stat(x, 'TOKENS', fmt(grand),
    `in ${fmt(t.in)} · out ${fmt(t.out)} · cache read ${fmt(t.cacheRead)} · cache write ${fmt(t.cacheWrite)}`);
  stat(x + q, 'MESSAGES', fmt(t.msgs), `${(t.msgs || 0).toLocaleString()} messages`);
  stat(x + q * 2, 'SESSIONS', fmt(t.sessions), `${(t.sessions || 0).toLocaleString()} sessions`);
  stat(x + q * 3, 'THINKING', fmt(t.think), `${(t.think || 0).toLocaleString()} thinking`);
  y += 3;

  // The engine totals are the headline comparison — reserve them at the bottom
  // BEFORE handing the leftover rows to the chart, so a short pane never drops them.
  const engY = r.y + r.h - 3;
  let room = engY - y - 1;

  // tokens/day — takes what it can get, down to a single sparkline row
  if (room >= 3) {
    const chartH = clamp(room - 4, 1, 5);
    s.text(x, y, 'TOKENS / DAY', 'd', W);
    sparkArea(s, x, y + 1, W, chartH, c.days.map((d) => d.total), 'h3');
    if (c.days.length) {
      const days = c.days, step = days.length / W;
      s.hit(x, y + 1, W, chartH, (cx) => {
        const a = Math.floor((cx - x) * step), b = Math.min(days.length, Math.max(a + 1, Math.floor((cx - x + 1) * step)));
        if (!days[a]) return;
        const sum = days.slice(a, b).reduce((n, d) => n + (d.total || 0), 0);
        say(`${days[a].date}${b - 1 > a ? ' → ' + days[b - 1].date : ''}: ${fmt(sum)} tokens`);
      }, { cell: true });
    }
    y += chartH + 1;
    if (c.days.length) {
      s.text(x, y, c.days[0].date.slice(5), 'dd', 8);
      s.text(x + W - 5, y, c.days[c.days.length - 1].date.slice(5), 'dd', 8);
      y++;
    }
    room = engY - y - 1;
  }

  // projects — fills whatever is still free
  if (room >= 2) {
    s.text(x, y, 'BY PROJECT', 'd', W);
    y++;
    const max = Math.max(...c.projects.map((p) => p.tokens), 1);
    const nameW = Math.min(12, Math.floor(W * 0.32));
    for (const p of c.projects.slice(0, engY - y)) {
      s.trunc(x, y, p.name, '', nameW);
      const bw = W - nameW - 7;
      bar(s, x + nameW + 1, y, bw, p.tokens / max, 'h2');
      s.text(x + nameW + 1 + bw + 1, y, fmt(p.tokens).padStart(5), 'd', 6);
      s.hit(x, y, W, 1, () => say(`${p.name}: ${p.tokens.toLocaleString()} tokens`));
      y++;
    }
  }

  // engines — 2 series, each labelled beside its own glyph
  const topModel = c.models.filter((m) => m.name !== '<synthetic>')[0];
  const cx = st.usage.codex;
  s.text(x, engY, '█', 'h4');
  s.trunc(x + 2, engY, `CLAUDE ${fmt(grand)}  ${topModel ? topModel.name : ''}`, '', W - 2);
  s.text(x, engY + 1, '█', 'h1');
  s.trunc(x + 2, engY + 1, `CODEX  ${fmt(cx.tokens)}  ${cx.note || cx.sessions + ' sessions'}`, 'd', W - 2);
  s.hit(x, engY, W, 1, () => say('claude models: ' + c.models.filter((m) => m.name !== '<synthetic>')
    .map((m) => `${m.name} ${fmt(m.tokens)}`).join(' · ')));
  s.hit(x, engY + 1, W, 1, () => say(`codex: ${fmt(cx.tokens)} tokens · ${cx.note || cx.sessions + ' sessions'}`));
}

function drawGithub(s, r, foc) {
  s.box(r, 'GITHUB', foc);
  const x = r.x + 2, W = r.w - 4;
  if (!st.gh) { s.text(x, r.y + 2, 'fetching…', 'd', W); return; }
  if (st.gh.error) { s.text(x, r.y + 2, 'error: ' + st.gh.error, 'e', W); return; }
  const g = st.gh;
  let y = r.y + 1;

  const uw = s.text(x, y, '@' + g.user, 'a2', W);
  s.hit(x, y, uw, 1, () => window.open('https://github.com/' + encodeURIComponent(g.user), '_blank', 'noopener'));

  // The heatmap IS this pane — reserve its rows at the bottom first, then give
  // the stats whatever is left, degrading block → one line → the header line.
  const heatY = r.y + r.h - 9;
  const room = heatY - (y + 2);

  // dithered avatar in the top-right corner, when there's room for it
  let statsW = W;
  const avH = Math.min(heatY - r.y - 2, 8);
  const avW = Math.round(avH * CH / CW);
  if (avH >= 5 && W - avW >= 34) {
    const ax = x + W - avW;
    s.image(ax, r.y + 1, avW, avH, '/api/art?u=' + encodeURIComponent(`https://github.com/${g.user}.png?size=240`));
    s.hit(ax, r.y + 1, avW, avH, () => openUrl('https://github.com/' + encodeURIComponent(g.user)), { quiet: true, cursor: 'pointer' });
    statsW = W - avW - 2;
  }
  const half = Math.floor(statsW / 2);
  const oneLine = `${g.total} contribs · ${g.currentStreak}d streak · best ${g.bestStreak}d · ${g.activeDays} active`;

  if (room >= 5) {
    y += 2;
    const pairs = [
      ['CONTRIBUTIONS', String(g.total), 'CURRENT', g.currentStreak + 'd'],
      ['BEST STREAK', g.bestStreak + 'd', 'ACTIVE DAYS', String(g.activeDays)],
    ];
    for (const [l1, v1, l2, v2] of pairs) {
      if (y + 2 > heatY) break;
      s.text(x, y, l1, 'd', half); s.text(x + half, y, l2, 'd', half);
      s.text(x, y + 1, v1, 'b', half); s.text(x + half, y + 1, v2, 'b', half);
      y += 3;
    }
  } else if (room >= 1) {
    y += 2;
    s.trunc(x, y, oneLine, 'b', statsW);
    y += 1;
  } else {
    // no spare rows at all — ride along on the @user line
    const tail = `${g.total} · ${g.currentStreak}d`;
    s.text(x + W - tail.length, y, tail, 'b', tail.length);
    y += 1;
  }
  y = Math.max(y, heatY);

  // heatmap: 7 rows of weeks, one cell per day, sequential ramp
  if (y + 7 <= r.y + r.h - 1) {
    const weeks = Math.min(Math.floor(W - 4), Math.ceil(g.days.length / 7));
    const start = Math.max(0, g.days.length - weeks * 7);
    const slice = g.days.slice(start);
    const firstDow = new Date(slice[0].date + 'T00:00').getDay();

    ['M', '', 'W', '', 'F', '', ''].forEach((lbl, i) => s.text(x, y + i, lbl, 'dd', 2));
    const ox = x + 2;
    slice.forEach((d, i) => {
      const idx = i + firstDow;
      const col = Math.floor(idx / 7), row = idx % 7;
      if (col >= weeks) return;
      const cls = d.level === 0 ? 'dd' : 'h' + d.level;
      s.put(ox + col, y + row, HEAT[d.level], cls);
    });
    // hovering a cell is a click target that reports the day
    s.hit(ox, y, weeks, 7, (cx, cy) => {
      const idx = (cx - ox) * 7 + (cy - y) - firstDow;
      const d = slice[idx];
      if (d) say(`${d.date}: ${d.count} contribution${d.count === 1 ? '' : 's'}`);
    }, { cell: true });
    y += 8;

    if (y < r.y + r.h - 1) {
      s.text(x, y, 'less ', 'dd', 6);
      HEAT.forEach((ch, i) => s.put(x + 5 + i, y, ch, i === 0 ? 'dd' : 'h' + i));
      s.text(x + 11, y, ' more', 'dd', 6);
    }
  }
}

function drawJournal(s, r, foc) {
  const editing = foc && mode === 'insert';
  s.box(r, editing ? 'JOURNAL ●REC' : 'JOURNAL', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;

  s.text(x, y, st.journalDate, 'a2', W);
  const hint = editing ? '[esc:save]' : '[i:edit]';
  s.text(x + W - hint.length, y, hint, editing ? 'a' : 'd', hint.length);
  s.hit(x + W - hint.length, y, hint.length, 1, editing ? stopInsert : startInsert);
  y += 2;

  // word-wrap the entry into the pane, then place a block cursor
  const avail = r.y + r.h - y - 3;
  const lines = wrap(st.journal, W);
  const cur = cursorRC(st.journal, st.jcur, W);
  const scroll = Math.max(0, cur.row - avail + 1);
  for (let i = 0; i < avail; i++) {
    const li = i + scroll;
    if (li >= lines.length) break;
    s.text(x, y + i, lines[li], '', W);
  }
  // click anywhere in the text to start editing with the cursor there
  const ty = y;
  s.hit(x, ty, W, Math.max(0, avail), (cx, cy) => {
    const at = indexAt(st.journal, W, cy - ty + scroll, cx - x);
    if (mode !== 'insert') startInsert();
    st.jcur = at;
  }, { quiet: true, cursor: 'text' });
  if (editing && cur.row - scroll >= 0 && cur.row - scroll < avail) {
    const cy = y + cur.row - scroll, cxp = x + cur.col;
    const under = S.cells[cy] && S.cells[cy][cxp];
    s.put(cxp, cy, under && under.ch !== ' ' ? under.ch : ' ', blinkOn() ? 'rev' : '');
  }
  if (!st.journal && !editing) s.text(x, y, '— empty —', 'dd', W);

  // 30-day density strip
  const sy = r.y + r.h - 2;
  if (sy > y) {
    s.text(x, sy - 1, 'LAST 30 DAYS', 'd', W);
    st.journalStrip.forEach((lvl, i) => {
      if (i >= W) return;
      s.put(x + i, sy, HEAT[lvl], lvl === 0 ? 'dd' : 'h' + lvl);
    });
    s.hit(x, sy, Math.min(W, st.journalStrip.length), 1, (cx) => {
      const d = st.journalStripInfo[cx - x];
      if (d) say(d.len ? `${d.date}: ${d.len} chars` : `${d.date}: no entry`);
    }, { cell: true });
  }
}

function drawFeed(s, r, foc) {
  s.box(r, 'FOR YOU', foc);
  const x = r.x + 2, W = r.w - 4;
  let y = r.y + 1;
  if (!st.news) { s.text(x, y + 1, 'loading feed…', 'd', W); return; }

  // group filter chips (TECH · DEV · WORLD …), with a count per group
  const groups = ['ALL', ...(st.news.groups || [])];
  let cx = x;
  for (const name of groups) {
    const n = name === 'ALL' ? st.news.items.length : st.news.items.filter((i) => i.group === name).length;
    const lbl = ` ${name} ${n} `;
    if (cx + lbl.length > x + W) break;
    const on = st.newsFilter === name;
    s.text(cx, y, lbl, on ? 'rev' : 'd', lbl.length);
    s.hit(cx, y, lbl.length, 1, () => { st.newsFilter = name; st.newsSel = 0; st.newsScroll = 0; st.newsFollow = true; dirty = true; });
    cx += lbl.length + 1;
  }
  y += 2;

  const items = feedItems();
  const avail = r.y + r.h - y - 1;
  const perItem = 2;
  const visible = Math.floor(avail / perItem);
  // keyboard selection drags the view along; the mouse wheel scrolls freely
  if (st.newsFollow) {
    if (st.newsSel < st.newsScroll) st.newsScroll = st.newsSel;
    if (st.newsSel >= st.newsScroll + visible) st.newsScroll = st.newsSel - visible + 1;
  }
  st.newsScroll = clamp(st.newsScroll, 0, Math.max(0, items.length - visible));

  for (let i = 0; i < visible; i++) {
    const it = items[i + st.newsScroll];
    if (!it) break;
    const selected = foc && (i + st.newsScroll) === st.newsSel;
    const ry = y + i * perItem;
    if (selected) s.fill(x - 1, ry, W + 2, 1, ' ', 'revd');
    s.trunc(x, ry, it.title, selected ? 'revd' : 'b', W);
    let meta = it.source;
    if (it.time) meta += '  ' + ago(it.time);
    if (it.score) meta += '  ▲' + it.score;
    if (it.comments) meta += '  ▸' + it.comments;
    if (it.stars) meta += `  ★${fmt(it.stars)} today`;
    if (it.lang) meta += '  ' + it.lang;
    s.trunc(x, ry + 1, meta, 'd', W);
    const idx = i + st.newsScroll;
    s.hit(x - 1, ry, W + 2, 2, () => openReader(idx));
  }
  if (items.length > visible) {
    const frac = st.newsScroll / Math.max(1, items.length - visible);
    const sy = y + Math.round(frac * (avail - 1));
    s.put(r.x + r.w - 1, sy, '█', 'a');
    // click the right border to jump the list there
    s.hit(r.x + r.w - 1, y, 1, avail, (cx, cy) => {
      st.newsFollow = false;
      st.newsScroll = Math.round((cy - y) / Math.max(1, avail - 1) * (items.length - visible));
    }, { cell: true });
  }
}

const feedItems = () => st.news ? st.news.items.filter((i) => st.newsFilter === 'ALL' || i.group === st.newsFilter) : [];

function drawClaude(s, r, foc) {
  const prompting = foc && mode === 'prompt';
  s.box(r, prompting ? 'CLAUDE ●' : 'CLAUDE', foc);
  const x = r.x + 2, W = r.w - 4;
  const inputY = r.y + r.h - 2;

  // transcript, wrapped, newest pinned to the bottom
  const lines = [];
  for (const m of st.chat) {
    const prefix = m.role === 'user' ? '❯ ' : m.role === 'sys' ? '· ' : '';
    const cls = m.role === 'user' ? 'a2' : m.role === 'sys' ? 'dd' : m.role === 'err' ? 'e' : '';
    for (const ln of wrap(prefix + m.text, W)) lines.push([ln, cls, m]);
    lines.push(['', '', null]);
  }
  const avail = inputY - r.y - 2;
  st.chatScroll = clamp(st.chatScroll, 0, Math.max(0, lines.length - avail));
  const start = Math.max(0, lines.length - avail - st.chatScroll);
  let run = null;                          // [message, firstRow, rowCount] — one hit per message
  const flushRun = () => {
    if (!run || run[0].role === 'sys') return;
    const msg = run[0];
    s.hit(x, run[1], W, run[2], () => copyText(msg.text));
  };
  for (let i = 0; i < avail; i++) {
    const L = lines[start + i];
    if (!L) break;
    s.text(x, r.y + 1 + i, L[0], L[1], W);
    if (run && run[0] === L[2]) run[2]++;
    else { flushRun(); run = L[2] ? [L[2], r.y + 1 + i, 1] : null; }
  }
  flushRun();

  // input line
  s.text(x, inputY - 1, '─'.repeat(W), 'dd', W);
  if (st.chatScroll > 0) {
    const lbl = ' ↓ latest ';
    s.text(x + W - lbl.length, inputY - 1, lbl, 'a', lbl.length);
    s.hit(x + W - lbl.length, inputY - 1, lbl.length, 1, () => { st.chatScroll = 0; });
  }
  s.text(x, inputY, '❯', 'a', 2);
  if (st.chatBusy) {
    const sp = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'][Math.floor(Date.now() / 90) % 10];
    s.text(x + 2, inputY, sp + ' thinking…', 'd', W);
  } else {
    const send = '[send]';
    const hasSend = prompting && st.chatIn.trim();
    const room = W - 4 - (hasSend ? send.length + 1 : 0);
    const shown = st.chatIn.slice(Math.max(0, st.chatIn.length - room));
    s.hit(x, inputY, W, 1, () => { if (mode !== 'prompt') startPrompt(); }, { quiet: true, cursor: 'text' });
    s.text(x + 2, inputY, shown, '', room + 1);
    if (prompting) s.put(x + 2 + shown.length, inputY, ' ', blinkOn() ? 'rev' : '');
    else if (!shown) s.text(x + 2, inputY, 'click or press / to ask', 'dd', W - 3);
    if (hasSend) {
      s.text(x + W - send.length, inputY, send, 'a', send.length);
      s.hit(x + W - send.length, inputY, send.length, 1, sendChat);
    }
  }
}


async function loadSpotify() {
  try {
    const d = await api('/api/spotify/now');
    st.sp = d;
    st.localProgress = d.progress || 0;
    st.lastPoll = Date.now();
    dirty = true;
  } catch { /* leave last good state */ }
}

async function ctl(action, value) {
  optimistic(action, value);
  const LABEL = { play: '▶ play', pause: '❚❚ pause', next: '⏭ next', prev: '⏮ previous', shuffle: 'shuffle ' + (value ? 'on' : 'off'),
    repeat: 'repeat ' + ({ off: 'off', context: 'all', track: 'one' }[value] || value), volume: 'volume ' + value + '%', seek: 'seek ' + mmss(value) };
  say(LABEL[action] || action);
  try {
    const r = await post('/api/spotify/control', { action, value });
    if (r.premium === false) { st.spNote = '⚠ control needs spotify premium'; say('playback control requires premium'); }
    else if (!r.ok) say(`spotify refused ${action} (${r.status})${r.status === 404 ? ' — no active device, open spotify first' : ''}`);
    setTimeout(loadSpotify, 400);
  } catch { say('control failed'); setTimeout(loadSpotify, 400); }
}

/** reflect a control in the UI immediately; the follow-up poll corrects it */
function optimistic(action, value) {
  const d = st.sp, now = Date.now();
  const pos = st.localProgress || d.progress || 0;
  if (action === 'pause' && d.state === 'playing') { d.state = 'paused'; d.progress = pos; }
  else if (action === 'play' && d.state === 'paused') { d.state = 'playing'; d.progress = pos; st.lastPoll = now; }
  else if (action === 'shuffle') d.shuffle = !!value;
  else if (action === 'repeat') d.repeat = value;
  else if (action === 'volume') d.volume = value;
  else if (action === 'seek') { d.progress = value; st.localProgress = value; st.lastPoll = now; }
  dirty = true;
}



setInterval(() => {
  if (typeof st === 'undefined') return;            // app.js may still be loading
  if (st.sp.state !== 'playing' || !st.sp.duration) return;
  st.localProgress = Math.min(st.sp.duration, st.sp.progress + (Date.now() - st.lastPoll));
  dirty = true;
}, 500);

let saveTimer = null;
const queueSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveJournal, 900); };

async function saveJournal() {
  try {
    await post('/api/journal', { date: st.journalDate, entry: st.journal });
    say('journal saved');
    loadJournalStrip();
  } catch { say('journal save failed'); }
}

async function loadJournal() {
  const j = await api('/api/journal');
  st.journalDate = j.today;
  st.journal = j.entry || '';
  st.jcur = st.journal.length;
  applyStrip(j.all);
  dirty = true;
}
async function loadJournalStrip() {
  try { applyStrip((await api('/api/journal')).all); } catch {}
}
function applyStrip(all) {
  const byDate = new Map((all || []).map((a) => [a.date, a.len]));
  const strip = [], info = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const k = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const len = byDate.get(k) || 0;
    strip.push(len === 0 ? 0 : len < 100 ? 1 : len < 300 ? 2 : len < 700 ? 3 : 4);
    info.push({ date: k, len });
  }
  st.journalStrip = strip;
  st.journalStripInfo = info;
  dirty = true;
}

async function sendChat() {
  const q = st.chatIn.trim();
  if (!q || st.chatBusy) return;
  st.chatHist.push(q); st.chatHi = -1;
  st.chatIn = '';
  if (q === 'clear') { st.chat = []; dirty = true; return; }
  st.chat.push({ role: 'user', text: q });
  st.chatBusy = true; st.chatScroll = 0; dirty = true;
  try {
    const r = await post('/api/chat', { prompt: q });
    st.chat.push({ role: r.ok ? 'assistant' : 'err', text: r.text });
  } catch (e) {
    st.chat.push({ role: 'err', text: 'request failed: ' + e.message });
  } finally {
    st.chatBusy = false; dirty = true;
  }
}


/* ══ registry ══ */

panel('MUSIC', {
  title: 'NOW PLAYING', blurb: 'spotify — transport, volume, art; zoom it to browse playlists',
  draw: (s, r, foc) => drawMusicPanel(s, r, foc), load: loadSpotify, every: 5000,
  wheel(steps) { if (zoom === 'MUSIC') LIB.scroll = Math.max(0, LIB.scroll + steps); },
  key(k) { if (zoom === 'MUSIC' && k === 'Backspace' && LIB.view === 'tracks') { libraryBack(); return true; } },
});

panel('USAGE', {
  title: 'AI USAGE', blurb: 'all-time claude + codex tokens, by day and project', w: 1.2,
  draw: drawUsage, every: 120000,
  load: (force) => api('/api/usage' + (force ? '?force=1' : '')).then((u) => { st.usage = u; }),
});

panel('GITHUB', {
  title: 'GITHUB', blurb: 'contribution heatmap and streaks',
  draw: drawGithub, every: 900000,
  load: (force) => api('/api/github' + (force ? '?force=1' : '')).then((g) => { st.gh = g; }),
});

panel('JOURNAL', {
  title: 'JOURNAL', blurb: "today's entry — click to write, autosaves",
  draw: drawJournal, every: 300000,
  load: () => (mode === 'insert' ? Promise.resolve() : loadJournal()),
});

panel('FEED', {
  title: 'FOR YOU', blurb: 'hn, lobsters, trending, tech + world news', w: 1.35,
  draw: drawFeed, every: 600000,
  load: (force) => api('/api/news' + (force ? '?force=1' : '')).then((n) => { st.news = n; }),
  key(k, e) {
    const items = feedItems();
    if (k === 'j' || k === 'ArrowDown') { st.newsSel = clamp(st.newsSel + 1, 0, items.length - 1); st.newsFollow = true; return true; }
    if (k === 'k' || k === 'ArrowUp') { st.newsSel = clamp(st.newsSel - 1, 0, items.length - 1); st.newsFollow = true; return true; }
    if (k === 'o') { openReader(st.newsSel); return true; }
    if (k === 'f') {
      const g = ['ALL', ...((st.news && st.news.groups) || [])];
      st.newsFilter = g[(g.indexOf(st.newsFilter) + 1) % g.length]; st.newsSel = 0; st.newsScroll = 0;
      return true;
    }
  },
  wheel(steps) { st.newsFollow = false; st.newsScroll = Math.max(0, st.newsScroll + steps); },
});

panel('CLAUDE', {
  title: 'CLAUDE', blurb: 'ask claude (read-only, no tools)',
  draw: drawClaude, every: Infinity,
  key(k) {
    if (k === 'j' || k === 'ArrowDown') { st.chatScroll = Math.max(0, st.chatScroll - 2); return true; }
    if (k === 'k' || k === 'ArrowUp') { st.chatScroll += 2; return true; }
  },
  wheel(steps) { st.chatScroll = Math.max(0, st.chatScroll - steps * 2); },
});
