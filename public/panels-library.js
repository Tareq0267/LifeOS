/* LIFE.OS — spotify library: playlists (with dithered covers) and their songs.
   Only shown when the Now Playing panel is zoomed. */
'use strict';

const LIB = {
  view: 'playlists',        // playlists | tracks
  list: null, loading: false, error: null, reconnect: false,
  open: null,               // the playlist being browsed { id, uri, name, owner, image, tracks }
  tracks: new Map(),        // id -> { tracks[], error? } | { loading: true }
  scroll: 0,
};

function loadLibrary(force) {
  if (LIB.loading) return;
  LIB.loading = true;
  api('/api/spotify/playlists' + (force ? '?force=1' : ''))
    .then((j) => {
      LIB.reconnect = !!j.needsReconnect;
      LIB.error = j.error || null;
      if (j.items) LIB.list = j;
    })
    .catch(() => { LIB.error = 'could not reach spotify'; })
    .finally(() => { LIB.loading = false; dirty = true; });
}

function openPlaylist(pl) {
  LIB.open = pl; LIB.view = 'tracks'; LIB.scroll = 0;
  if (!LIB.tracks.has(pl.id) || LIB.tracks.get(pl.id).error) {
    LIB.tracks.set(pl.id, { loading: true });
    api('/api/spotify/playlist?id=' + encodeURIComponent(pl.id))
      .then((j) => { LIB.tracks.set(pl.id, j); })
      .catch(() => { LIB.tracks.set(pl.id, { error: 'could not load songs', tracks: [] }); })
      .finally(() => { dirty = true; });
  }
  dirty = true;
}
function libraryBack() { LIB.view = 'playlists'; LIB.scroll = 0; dirty = true; }

/** play a playlist (from a song), or liked songs from a song onwards */
async function playFrom(pl, index) {
  const data = LIB.tracks.get(pl.id) || {};
  const list = data.tracks || [];
  let value;
  if (pl.id === 'liked') {
    if (!list.length) return say('no songs loaded yet');
    value = { uris: list.slice(index || 0, (index || 0) + 100).map((t) => t.uri) };
  } else {
    value = { context: pl.uri };
    if (index != null && list[index]) value.track = list[index].uri;
  }
  const song = index != null && list[index] ? list[index].name : pl.name;
  say(`▶ ${song}`);
  try {
    const r = await post('/api/spotify/control', { action: 'playContext', value });
    if (r.premium === false) { st.spNote = '⚠ playing needs spotify premium'; say('playback control requires premium'); }
    else if (!r.ok) say(`spotify refused (${r.status})${r.status === 404 ? ' — no active device, open spotify first' : r.error ? ': ' + r.error : ''}`);
  } catch { say('play failed'); }
  setTimeout(loadSpotify, 600);
}

const LIKED = { id: 'liked', uri: null, name: 'Liked Songs', owner: 'you', image: null };

function drawLibrary(s, r, foc) {
  const x = r.x + 2, W = r.w - 4;
  const bottom = r.y + r.h - 1;
  if (!LIB.list && !LIB.loading && !LIB.error && !LIB.reconnect) loadLibrary();

  if (LIB.view === 'tracks' && LIB.open) return drawPlaylistTracks(s, r, foc);

  s.box(r, 'LIBRARY', foc);
  let y = r.y + 1;
  if (LIB.reconnect) {
    s.text(x, y + 1, 'spotify needs one more permission to show your playlists', 'b', W);
    s.text(x, y + 2, '(reading playlists + liked songs). reconnect once:', 'd', W);
    button(s, x, y + 4, '[ reconnect spotify ]', () => { location.href = '/api/spotify/login'; }, 'a');
    return;
  }
  if (!LIB.list) {
    s.text(x, y + 1, LIB.error ? 'library: ' + LIB.error : `${spin()} loading your playlists…`, LIB.error ? 'e' : 'd', W);
    if (LIB.error) button(s, x, y + 3, '[retry]', () => loadLibrary(true), 'a');
    return;
  }

  const lists = [{ ...LIKED, tracks: LIB.list.liked }, ...LIB.list.items];
  s.text(x, y, `${LIB.list.items.length} playlists`, 'd');
  button(s, x + W - 9, y, '[refresh]', () => { LIB.tracks.clear(); loadLibrary(true); }, 'd');
  y += 2;

  // grid of square covers
  const imgH = clamp(Math.floor((r.h - 6) / 3) - 3, 5, 9);
  const imgW = Math.round(imgH * CH / CW);
  const tileW = Math.max(imgW, 16) + 3, tileH = imgH + 4;
  const cols = Math.max(1, Math.floor((W + 3) / tileW));
  const rowsVisible = Math.max(1, Math.floor((bottom - y) / tileH));
  const totalRows = Math.ceil(lists.length / cols);
  LIB.scroll = clamp(LIB.scroll, 0, Math.max(0, totalRows - rowsVisible));

  lists.forEach((pl, i) => {
    const row = Math.floor(i / cols) - LIB.scroll, col = i % cols;
    if (row < 0 || row >= rowsVisible) return;
    const tx = x + col * tileW, ty = y + row * tileH;
    const nameW = tileW - 3;
    const playing = pl.uri && st.sp.context === pl.uri;
    if (pl.image) s.image(tx, ty, imgW, imgH, '/api/art?u=' + encodeURIComponent(pl.image));
    else {
      s.box({ x: tx, y: ty, w: imgW, h: imgH }, '', false);
      const glyph = pl.id === 'liked' ? '♥' : '♪';
      s.text(tx + Math.floor(imgW / 2), ty + Math.floor(imgH / 2), glyph, pl.id === 'liked' ? 'a' : 'd', 1);
    }
    s.trunc(tx, ty + imgH, (playing ? '▶ ' : '') + pl.name, playing ? 'a' : 'b', nameW);
    s.trunc(tx, ty + imgH + 1, pl.tracks != null ? `${pl.tracks} songs` : pl.owner || '', 'd', nameW);
    s.hit(tx, ty, nameW, imgH + 2, () => openPlaylist(pl));
  });
  if (totalRows > rowsVisible) {
    const frac = LIB.scroll / Math.max(1, totalRows - rowsVisible);
    s.put(r.x + r.w - 1, y + Math.round(frac * (bottom - y - 1)), '█', 'a');
  }
}

function drawPlaylistTracks(s, r, foc) {
  const pl = LIB.open;
  const data = LIB.tracks.get(pl.id) || { loading: true };
  const x = r.x + 2, W = r.w - 4;
  const bottom = r.y + r.h - 1;
  s.box(r, 'LIBRARY › ' + pl.name, foc);
  let y = r.y + 1;

  // header: cover + name + actions
  const coverH = 6, coverW = Math.round(coverH * CH / CW);
  if (pl.image) s.image(x, y, coverW, coverH, '/api/art?u=' + encodeURIComponent(pl.image));
  else { s.box({ x, y, w: coverW, h: coverH }, '', false); s.text(x + Math.floor(coverW / 2), y + 2, pl.id === 'liked' ? '♥' : '♪', 'a', 1); }
  const hx = x + coverW + 2, hW = W - coverW - 2;
  s.trunc(hx, y, pl.name, 'b', hW);
  const count = data.tracks ? data.tracks.length : pl.tracks;
  s.trunc(hx, y + 1, [pl.owner ? 'by ' + pl.owner : null, count != null ? `${count} songs` : null].filter(Boolean).join('  ·  '), 'd', hW);
  let bx = hx;
  bx += button(s, bx, y + 3, '[‹ back]', libraryBack, 'a') + 2;
  if (data.tracks && data.tracks.length) bx += button(s, bx, y + 3, '[▶ play]', () => playFrom(pl, pl.id === 'liked' ? 0 : null), 'a') + 2;
  y += coverH + 1;

  if (data.loading) { s.text(x, y, `${spin()} loading songs…`, 'd', W); return; }
  if (data.error && !(data.tracks || []).length) { wrap(data.error, W).forEach((l, i) => s.text(x, y + i, l, 'e', W)); return; }

  // song list: # · name · artist · length
  const list = data.tracks;
  const numW = String(list.length).length + 1;
  const durW = 5;
  const nameW = Math.floor((W - numW - durW - 2) * 0.55);
  const artW = W - numW - durW - 2 - nameW - 1;
  s.text(x + numW, y, 'SONG', 'dd'); s.text(x + numW + nameW + 1, y, 'ARTIST', 'dd');
  y++;
  const avail = bottom - y;
  LIB.scroll = clamp(LIB.scroll, 0, Math.max(0, list.length - avail));
  for (let i = LIB.scroll, row = y; i < list.length && row < bottom; i++, row++) {
    const t = list[i];
    const playing = st.sp.uri && st.sp.uri === t.uri;
    s.text(x, row, playing ? '▶' : String(i + 1).padStart(numW - 1), playing ? 'a' : 'dd', numW);
    s.trunc(x + numW, row, t.name, playing ? 'a' : 'b', nameW);
    s.trunc(x + numW + nameW + 1, row, t.artist, 'd', artW);
    s.text(x + W - durW, row, mmss(t.ms).padStart(durW), 'dd', durW);
    s.hit(x, row, W, 1, () => playFrom(pl, i));
  }
  if (list.length > avail) {
    const frac = LIB.scroll / Math.max(1, list.length - avail);
    s.put(r.x + r.w - 1, y + Math.round(frac * (avail - 1)), '█', 'a');
  }
}

/* zoomed: player on the left, library on the right. otherwise: the normal player */
function drawMusicPanel(s, r, foc) {
  if (zoom === 'MUSIC' && r.w >= 100 && r.h >= 18) {
    const lw = clamp(Math.floor(r.w * 0.34), 56, 78);
    drawMusic(s, { x: r.x, y: r.y, w: lw, h: r.h }, foc);
    drawLibrary(s, { x: r.x + lw, y: r.y, w: r.w - lw, h: r.h }, foc);
    return;
  }
  drawMusic(s, r, foc);
  if (r.h > 12 && r.w > 40 && !st.spNote) {
    const hint = 'zoom [+] to browse playlists';
    s.text(r.x + r.w - hint.length - 2, r.y + r.h - 2, hint, 'dd', hint.length);
  }
}
