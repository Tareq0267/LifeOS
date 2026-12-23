/* ══════════════════════════════════════════════════════════════
   LIFE.OS — CRT mode

   A WebGL2 port of the cool-retro-term rendering pipeline.
   Original work: Copyright (c) 2013-2026 Filippo Scognamiglio
   https://github.com/Swordfish90/cool-retro-term
   This port: modified for LIFE.OS, December 2026.

   This file (and only code derived from it) is free software: you can redistribute it
   and/or modify it under the terms of the GNU General Public License as published by the
   Free Software Foundation, either version 3 of the License, or (at your option) any later
   version. It comes WITHOUT ANY WARRANTY. Full text: licenses/GPL-3.0.txt

   How a frame is made
     cells → a tiny canvas, one canvas pixel per font pixel (cell = 6×12)
       burn-in   phosphor afterglow, accumulated whenever the text changes
       bloom     wide blur of the text
       frame     the bezel, its shadow and the ambient light on the glass
       static    curvature, rgb shift, bloom, reflections on the bezel
       dynamic   noise, jitter, h-sync wobble, glow line, scanlines, phosphor colour, flicker
   E-INK presets (eink.js) skip all of that for one pass that fakes an electrophoretic panel.
   The character grid underneath is untouched; it only goes invisible, so every click,
   key and hover works as before (pointer positions are bent through the same curve).
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* Presets: values are cool-retro-term's own, except the first.
   raster: 0 none · 1 scanlines · 2 pixels · 3 subpixels · 4 none ("modern") */
const CRT_PRESETS = [
  { name: 'LIFE.OS', bg: '#000000', font: '#2bff93', frame: '#cfcfcf', ambientLight: 0.3, bloom: 0.6, brightness: 0.5, burnIn: 0.35, chroma: 0.45, contrast: 0.85, flickering: 0.1, glowingLine: 0.2, horizontalSync: 0.08, jitter: 0.2, raster: 1, rgbShift: 0.1, saturation: 0.1, curvature: 0.35, radius: 0.25, noise: 0.1, margin: 0.4, frameSize: 0.3, shine: 0.4 },
  { name: 'DEFAULT AMBER', bg: '#000000', font: '#ff8100', frame: '#cfcfcf', ambientLight: 0.3, bloom: 0.6, brightness: 0.5, burnIn: 0.3, chroma: 0.2, contrast: 0.8, flickering: 0.1, glowingLine: 0.2, horizontalSync: 0.1, jitter: 0.2, raster: 0, rgbShift: 0, saturation: 0.2, curvature: 0.2, radius: 0.1, noise: 0.1, margin: 0.3, frameSize: 0.1, shine: 0.3 },
  { name: 'MONOCHROME GREEN', bg: '#000000', font: '#0ccc68', frame: '#d4d4d4', ambientLight: 0.3, bloom: 0.5, brightness: 0.5, burnIn: 0.3, chroma: 0, contrast: 0.8, flickering: 0.1, glowingLine: 0.2, horizontalSync: 0.1, jitter: 0.2, raster: 0, rgbShift: 0, saturation: 0, curvature: 0.3, radius: 0.2, noise: 0.1, margin: 0.3, frameSize: 0.1, shine: 0.1 },
  { name: 'DEEP BLUE', bg: '#000000', font: '#7fb4ff', frame: '#ffffff', ambientLight: 0, bloom: 0.6, brightness: 0.5, burnIn: 0.3, chroma: 1, contrast: 0.8, flickering: 0.1, glowingLine: 0.2, horizontalSync: 0.1, jitter: 0.2, raster: 0, rgbShift: 0, saturation: 0.2, curvature: 0.4, radius: 0.1, noise: 0.1, margin: 0.3, frameSize: 0.1, shine: 0.9 },
  { name: 'COMMODORE 64', bg: '#3b3b8f', font: '#a9a7ff', frame: '#999999', ambientLight: 0.4, bloom: 0.4, brightness: 0.6, burnIn: 0.1, chroma: 0, contrast: 0.7, flickering: 0.1, glowingLine: 0.1, horizontalSync: 0, jitter: 0, raster: 1, rgbShift: 0, saturation: 0, curvature: 0.5, radius: 0.1, noise: 0.1, margin: 0.3, frameSize: 0.5, shine: 0 },
  { name: 'COMMODORE PET', bg: '#000000', font: '#ffffff', frame: '#000000', ambientLight: 0, bloom: 0.4, brightness: 0.5, burnIn: 0.4, chroma: 0, contrast: 0.8, flickering: 0.2, glowingLine: 0.3, horizontalSync: 0.2, jitter: 0.15, raster: 1, rgbShift: 0, saturation: 0, curvature: 0.7, radius: 0.3, noise: 0.2, margin: 0.2, frameSize: 0.5, shine: 0.6 },
  { name: 'APPLE ][', bg: '#001100', font: '#4dff6b', frame: '#ffffff', ambientLight: 1, bloom: 0.3, brightness: 0.5, burnIn: 0.3, chroma: 0, contrast: 0.8, flickering: 0.2, glowingLine: 0.3, horizontalSync: 0.2, jitter: 0.2, raster: 1, rgbShift: 0, saturation: 0, curvature: 0.5, radius: 0.3, noise: 0.2, margin: 0, frameSize: 0.2, shine: 0.8 },
  { name: 'ATARI 400', bg: '#0f1f5a', font: '#8ed6ff', frame: '#cccccc', ambientLight: 0.1, bloom: 0.1, brightness: 0.6, burnIn: 0.2, chroma: 0, contrast: 0.9, flickering: 0.1, glowingLine: 0.1, horizontalSync: 0, jitter: 0, raster: 1, rgbShift: 0, saturation: 0, curvature: 0.4, radius: 0.2, noise: 0.1, margin: 0.2, frameSize: 0.4, shine: 0.3 },
  { name: 'IBM VGA 8X16', bg: '#000000', font: '#c0c0c0', frame: '#ffffff', ambientLight: 0.2, bloom: 0.2, brightness: 0.6, burnIn: 0.1, chroma: 0.5, contrast: 1, flickering: 0.1, glowingLine: 0.1, horizontalSync: 0, jitter: 0, raster: 1, rgbShift: 0.1, saturation: 0, curvature: 0.3, radius: 0.1, noise: 0, margin: 0.2, frameSize: 0.1, shine: 0.3 },
  // { name: 'IBM 3278 REBORN', bg: '#000000', font: '#3cff7a', frame: '#ffffff', ambientLight: 0.2, bloom: 0.2, brightness: 0.5, burnIn: 0.5, chroma: 0, contrast: 0.8, flickering: 0, glowingLine: 0, horizontalSync: 0, jitter: 0, raster: 4, rgbShift: 0, saturation: 0, curvature: 0, radius: 0, noise: 0, margin: 0.1, frameSize: 0, shine: 0.2 },
  // { name: 'NEON CYAN', bg: '#001018', font: '#52f7ff', frame: '#c3c3c3', ambientLight: 0.1, bloom: 0.6, brightness: 0.6, burnIn: 0.1, chroma: 1, contrast: 0.9, flickering: 0.1, glowingLine: 0.2, horizontalSync: 0, jitter: 0.1, raster: 4, rgbShift: 0, saturation: 0.6, curvature: 0, radius: 0, noise: 0.1, margin: 0.1, frameSize: 0, shine: 0.2 },
  // { name: 'GHOST TERMINAL', bg: '#0b1014', font: '#a6b3c0', frame: '#a7a7a7', ambientLight: 0.3, bloom: 0.3, brightness: 0.6, burnIn: 0.2, chroma: 0, contrast: 0.5, flickering: 0, glowingLine: 0.1, horizontalSync: 0, jitter: 0, raster: 4, rgbShift: 0, saturation: 0, curvature: 0, radius: 0, noise: 0.1, margin: 0.1, frameSize: 0, shine: 0.2 },
  // { name: 'PLASMA', bg: '#070014', font: '#ff9bd6', frame: '#d0d0d0', ambientLight: 0.1, bloom: 0.7, brightness: 0.6, burnIn: 0.1, chroma: 1, contrast: 0.8, flickering: 0.1, glowingLine: 0.2, horizontalSync: 0, jitter: 0.1, raster: 4, rgbShift: 0.1, saturation: 0.8, curvature: 0, radius: 0, noise: 0.1, margin: 0.1, frameSize: 0, shine: 0.2 },
  // { name: 'BORING', bg: '#000000', font: '#ffffff', frame: '#c0c0c0', ambientLight: 0.1, bloom: 0.5, brightness: 0.5, burnIn: 0.05, chroma: 1, contrast: 0.8, flickering: 0, glowingLine: 0.1, horizontalSync: 0, jitter: 0, raster: 4, rgbShift: 0, saturation: 0, curvature: 0, radius: 0, noise: 0, margin: 0, frameSize: 0, shine: 0.2 },
  ...EINK.presets,                                    // eink.js
];

const CRT = (() => {
  const lint = (a, b, t) => (1 - t) * a + t * b;
  const CURVATURE_SIZE = 0.6, MIN_FADE = 0.16, MAX_FADE = 1.6, BLOOM_PX = 22;
  const VW = 6, VH = 12, BASE = 9;                     // font cell in virtual pixels, baseline row
  const FPS = 30;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  let on = true, preset = 0, zoomStep = 0;
  try {
    on = localStorage.getItem('lifeos.crt') !== '0';
    preset = Math.max(0, CRT_PRESETS.findIndex((p) => p.name === localStorage.getItem('lifeos.crt.preset')));
    zoomStep = clamp(+localStorage.getItem('lifeos.crt.zoom') || 0, -4, 8);
  } catch {}
  const q = new URLSearchParams(location.search).get('crt');
  if (q === '0') on = false; else if (q === '1') on = true;
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  const canvas = document.getElementById('crt');
  let gl = null, prog = {}, tex = {}, fbo = {}, broken = false;
  let W = 0, H = 0, dpr = 1;                            // window, css px
  let vw = 1, vh = 1, k = 2, ox = 0, oy = 0;            // virtual canvas, css px per virtual px, grid origin
  const P = () => CRT_PRESETS[preset];

  /* ── colours, mixed the way ApplicationSettings.qml does ── */
  const rgb = (h) => hexRGB(h).map((v) => v / 255);
  const mix3 = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
  function colours() {
    const p = P(), bg0 = rgb(p.bg), sat = mix3(rgb(p.font), [1, 1, 1], p.saturation * 0.5);
    const c = 0.7 + p.contrast * 0.3;
    const font = mix3(bg0, sat, c), bg = mix3(sat, bg0, c);
    const light = mix3(font, bg, 0.2).map((v) => v * 0.2);
    const frame = mix3(light, rgb(p.frame).map((v) => Math.min(1, v + 0.1)), 0.125 + 0.75 * p.ambientLight);
    return { font, bg, frame };
  }

  /* ── geometry: one curve, shared by the shaders and the mouse ── */
  const norm = () => 1024 / (0.5 * W + 0.5 * H);
  const curvature = () => P().curvature * CURVATURE_SIZE * Math.min(norm(), 1.4);
  const frameSize = () => P().frameSize * 0.05 * Math.min(norm(), 1.4);
  const radius = () => lint(4, 120, P().radius) * Math.min(1, Math.min(W, H) / 700);
  function bend(px, py) {
    const f = frameSize(), x = px / W * (1 + 2 * f) - f, y = py / H * (1 + 2 * f) - f;
    const cx = x - 0.5, cy = y - 0.5, d = (cx * cx + cy * cy) * curvature();
    return { x: (x + cx * (1 + d) * d) * W, y: (y + cy * (1 + d) * d) * H };
  }

  /** called by fit(): picks the cell size and margins while CRT mode is on */
  function metrics() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    // aim for ~44 rows, cells at least 18px tall, snapped to half device pixels so font pixels stay even
    const density = Math.max(1, Math.round(Math.max(1.5, H / 44 / VH) * dpr * 2) / 2 + zoomStep * 0.5);
    k = density / dpr;
    vw = Math.ceil(W / k); vh = Math.ceil(H / k);
    const m = (lint(1, 40, P().margin) + (1 - Math.SQRT1_2) * radius()) / k;
    const cols = Math.max(32, Math.floor((vw - 2 * m) / VW)), rows = Math.max(16, Math.floor((vh - 2 * m) / VH));
    ox = Math.max(0, Math.floor((vw - cols * VW) / 2)); oy = Math.max(0, Math.floor((vh - rows * VH) / 2));
    DITHER.dot = k;                                     // images dither on the same pixels as the text
    sizeGL();
    return { cw: VW * k, ch: VH * k, padX: ox * k, padY: oy * k, cols, rows };
  }

  /* ══ TEXT → PIXELS ══ */
  const text = document.createElement('canvas'), tc = text.getContext('2d');
  const comp = document.createElement('canvas'), cc = comp.getContext('2d');
  let rowSig = [], imgSig = '', ink = null;

  // glyphs the pixel font lacks, swapped for ones it has
  const SWAP = { '⇄': '↔', '⇡': '↑', '⏎': '↵', '⏭': '»', '⏮': '«', '◌': '○', '◐': '●', '★': '*', '⚙': '¤', '⚠': '!', '❯': '>', '⤷': '└', '⎇': 'Y' };
  const fits = new Map();
  function glyph(ch, x, y) {
    const code = ch.codePointAt(0);
    if (code > 0x2800 && code < 0x2900) {               // braille spinner: draw the dots
      const b = code - 0x2800;
      [[1, 0, 0], [2, 0, 1], [4, 0, 2], [8, 1, 0], [16, 1, 1], [32, 1, 2], [64, 0, 3], [128, 1, 3]]
        .forEach(([bit, dx, dy]) => { if (b & bit) tc.fillRect(x + 1 + dx * 2, y + 2 + dy * 2, 1, 1); });
      return;
    }
    if (ch === '❚') { tc.fillRect(x + 1, y + 2, 3, 8); return; }
    ch = SWAP[ch] || ch;
    let w = fits.get(ch);
    if (w === undefined) { w = tc.measureText(ch).width; fits.set(ch, w); }
    if (Math.abs(w - VW) < 0.01 || !w) tc.fillText(ch, x, y + BASE);
    else { tc.save(); tc.translate(x, y + BASE); tc.scale(Math.min(1, VW / w), 1); tc.fillText(ch, 0, 0); tc.restore(); }
  }

  function palette() {
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    const c = { '': v('--fg'), a: v('--acc'), a2: v('--acc2'), b: v('--bright'), d: v('--dim'), dd: v('--dimmer'), ghost: v('--ghost'), w: v('--warn'), e: v('--bad'), h1: v('--h1'), h2: v('--h2'), h3: v('--h3'), h4: v('--h4') };
    return { c, bg: v('--bg'), hov: v('--hov') };
  }

  function drawRow(s, y, lit, hov) {
    const py = oy + y * VH;
    tc.save();
    tc.beginPath(); tc.rect(0, py, vw, VH); tc.clip();
    tc.fillStyle = ink.bg; tc.fillRect(0, py, vw, VH);
    const row = s.cells[y];
    for (let x = 0; x < s.cols; x++) {
      const { ch, cls } = row[x];
      const h = lit && (lit.cell ? x === hov.x && y === hov.y : s.hitAt(x, y) === lit);
      let bg = null, fg = ink.c[cls] || ink.c[''];
      if (h) { bg = ink.hov; fg = ink.c.b; }
      if (cls === 'rev') { bg = ink.c.a; fg = ink.bg; } else if (cls === 'revd') { bg = ink.hov; fg = ink.c.b; }
      const px = ox + x * VW;
      if (bg) { tc.fillStyle = bg; tc.fillRect(px, py, VW, VH); }
      if (ch !== ' ') { tc.fillStyle = fg; glyph(ch, px, py); }
    }
    tc.restore();
  }

  /** called at the end of every app frame; redraws only the rows that changed */
  function sync(s, hov) {
    if (!on || !gl) return;
    if (!ink) ink = palette();
    const hh = hov && s.hitAt(hov.x, hov.y), lit = hh && !hh.quiet ? hh : null;
    tc.font = `${VH}px LifeCRT, "Cascadia Mono", Consolas, monospace`;
    tc.textBaseline = 'alphabetic';
    const eink = P().eink;
    if (eink && !paper.ready()) return;                    // the panel is still busy: catch up next frame
    let changed = false, rowsChanged = 0;
    for (let y = 0; y < s.rows; y++) {
      if (rowSig[y] === rowHtml[y]) continue;
      rowSig[y] = rowHtml[y];
      drawRow(s, y, lit, hov); changed = true; rowsChanged++;
    }
    const imgs = [...gfx.children].filter((c) => !c.hidden);
    const sig = imgs.map((c) => (c._id = c._id || ++imgId) + c.style.left + c.style.top).join('|');
    if (sig !== imgSig) { imgSig = sig; changed = true; }
    if (changed) {
      cc.drawImage(text, 0, 0);
      for (const c of imgs) {
        const st = c.style;
        cc.imageSmoothingEnabled = !c.classList.contains('dither');
        cc.imageSmoothingQuality = 'high';
        const at = [Math.round((parseFloat(st.left) / k - ox) / VW) * VW + ox, Math.round((parseFloat(st.top) / k - oy) / VH) * VH + oy,
          Math.round(parseFloat(st.width) / k), Math.round(parseFloat(st.height) / k)];
        cc.drawImage(c, ...at);
        if (eink && c.classList.contains('dither')) EINK.fixImage(cc, P(), ...at);
      }
      if (eink) { paper.upload(rowsChanged > s.rows * 0.5); fresh = true; }
      else upload();
    }
    canvas.style.cursor = scr.style.cursor;
  }
  let imgId = 0;

  /* ══ SHADERS ══  uv runs top-left → bottom-right everywhere */
  const HEAD = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float max2(vec2 v){return max(v.x,v.y);} float min2(vec2 v){return min(v.x,v.y);}
float prod2(vec2 v){return v.x*v.y;}
float grey(vec3 v){return dot(v,vec3(0.21,0.72,0.04));}
float rand2(vec2 v){return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453);}
uniform float curvature, frameSize;
vec2 distort(vec2 c){
  vec2 p=c*(1.0+frameSize*2.0)-frameSize, cc=p-0.5;
  float d=dot(cc,cc)*curvature;
  return p+cc*(1.0+d)*d;
}
`;
  const VERT = `#version 300 es
in vec2 p; out vec2 uv; uniform float flip;
void main(){ uv=p; gl_Position=vec4((p*2.0-1.0)*vec2(1.0,flip),0.0,1.0); }`;

  const SRC = {
    burn: `uniform sampler2D txt, acc; uniform float decay;
void main(){
  vec3 t=texture(txt,uv).rgb; vec4 a=texture(acc,uv);
  vec3 c=max(a.rgb-vec3(max(0.0,decay-a.a)),t);
  o=vec4(c,step(grey(c),grey(t)));
}`,
    copy: `uniform sampler2D src; void main(){ o=vec4(texture(src,uv).rgb,1.0); }`,
    ...EINK.shaders,                                   // eink.js
    // outside the screen counts as transparent, so the glow falls off towards the bezel
    blur: `uniform sampler2D src; uniform vec2 dir; uniform float alphaIn;
void main(){
  vec4 sum=vec4(0.0); float n=0.0;
  for(int i=-12;i<=12;i++){
    float f=float(i), w=exp(-f*f/50.0); vec2 c=uv+dir*f; n+=w;
    if(min2(c)<0.0||max2(c)>1.0) continue;
    vec4 t=texture(src,c); sum+=vec4(t.rgb,mix(1.0,t.a,alphaIn))*w;
  }
  o=sum/n;
}`,
    frame: `uniform vec3 frameColor; uniform float radius, ambient, shine; uniform vec2 view;
float sdf(vec2 p){ vec2 d=abs((p-0.5)*view)-(view*0.5-radius); return length(max(d,0.0))+min(max2(d),0.0)-radius; }
void main(){
  vec2 c=distort(uv); float s=max(radius,0.5)/min2(view);
  float a=smoothstep(-s,s,c.x-c.y), b=smoothstep(-s,s,c.x+c.y-1.0);
  float e=min(a,b), so=min(1.0-a,b), w=min(1.0-a,1.0-b), n=min(a,1.0-b);
  float dist=sdf(c);
  float shadow=(e*0.66+w*0.66+n*0.33+so)*smoothstep(0.0,5.0,dist);
  float inside=smoothstep(0.0,1.0,-dist);
  float alpha=mix(1.0-shine*0.4,0.3*ambient,inside);
  float glass=clamp(ambient*sqrt(max(0.0,prod2(c*(1.0-c.yx))*25.0))*inside,0.0,1.0);
  vec3 tint=clamp(frameColor*shadow+(rand2(uv*view)-0.5)*0.04,0.0,1.0);
  o=vec4(mix(tint,vec3(glass),inside),alpha);
}`,
    stat: `uniform sampler2D src, bloomTex; uniform float rgbShift, bloom, shine, brightness, density; uniform vec2 vres;
// font pixels stay square but with the soft edge an electron beam leaves
vec3 beam(vec2 c){ vec2 p=c*vres, m=floor(p+0.5); return texture(src,(m+clamp((p-m)*density*0.6,-0.5,0.5))/vres).rgb; }
void main(){
  vec2 c=distort(uv), in01=step(vec2(0.0),c)-step(vec2(1.0),c);
  float shown=max2(in01), screen=min2(in01), refl=shown-screen;
  vec2 t=mix(mix(c,-c,step(c,vec2(0.0))),2.0-c,step(vec2(1.0),c));   // mirror onto the bezel
  vec3 col=beam(t);
  if(rgbShift>0.0){
    vec3 r=beam(t+vec2(rgbShift,0.0)), l=beam(t-vec2(rgbShift,0.0));
    col=l*vec3(0.10,0.20,0.30)+r*vec3(0.30,0.20,0.10)+col*0.60;
  }
  vec4 b=texture(bloomTex,t);
  vec3 f=col*shown;
  f+=clamp(b.rgb*screen*bloom*b.a,0.0,0.5);
  f/=1.0+bloom;
  f=mix(f,mix(b.rgb*b.a*2.0,f,shine*0.5),refl*step(0.0001,shine));
  f*=brightness;
  o=vec4(clamp(f+(rand2(uv)-0.5)*0.025,0.0,1.0),1.0);
}`,
    dyn: WEATHER.glsl + `uniform sampler2D noiseTex, screenTex, burnTex, frameTex;
uniform vec3 fontColor, bgColor; uniform vec2 vres, rasterRes, noiseScale; uniform int raster;
uniform float time, rasterOn, burnDecay, burnOn, staticNoise, glowLine, chroma, jitter, hsync, flicker, bloom;
vec3 rasterize(vec2 c, vec3 t){
  if(raster<1||raster>3) return t;
  vec2 g=fract(c*rasterRes)*2.0-1.0;
  float mask=raster==2 ? 1.0-dot(g,g) : 1.0-abs(g.y);
  vec3 r=t;
  if(raster==3) r*=(3.0+sin(c.x*6.2831853*rasterRes.x+3.14159265*vec3(0.5,-0.1666667,-0.8333333)))/4.0;
  return mix(t,mix((0.7+0.1*r)*r,(1.3-0.2*r)*r,mask),rasterOn);
}
void main(){
  vec4 n0=texture(noiseTex,vec2(fract(time/2.048),fract(time/1048.576)));
  float str=mix(0.05,0.35,hsync), rv=str-n0.r;
  float dScale=step(0.0,rv)*rv*str*hsync, dFreq=mix(4.0,40.0,n0.g);
  vec3 wet=glass(uv);                                    // weather.js: drops on the glass refract what's behind
  vec2 gu=uv+wet.xy;
  vec2 sc=distort(gu), c=gu;
  c.x+=sin((c.y+time)*dFreq)*dScale;
  vec4 n=texture(noiseTex,noiseScale*c+vec2(fract(time/0.051),fract(time/0.237)));
  vec2 tc=c+(n.ba-0.5)*vec2(0.007,0.002)*jitter*jitter;
  vec4 fr=texture(frameTex,gu);
  float add=0.0001+n.a*staticNoise*(1.0-length(uv-0.5)*1.3);
  add+=fract(smoothstep(-120.0,0.0,c.y*vres.y-(vres.y+120.0)*fract(time*0.15)))*glowLine;
  add*=1.0-fr.a;
  vec3 t=texture(screenTex,tc).rgb*(1.0+bloom);
  float fog=fogAt(uv,wet.z);
  if(fog>0.01){                                          // mist on the glass scatters the picture behind it
    vec3 bl=vec3(0.0); float r=fog*6.0;
    for(int i=0;i<8;i++){ float a=float(i)*0.785398+n.b; bl+=texture(screenTex,tc+vec2(cos(a),sin(a))*r*(0.5+0.5*fract(float(i)*0.618))/vres).rgb; }
    t=mix(t,bl/8.0*(1.0+bloom),smoothstep(0.0,0.7,fog));
  }
  vec2 ins=step(vec2(0.0),sc)-step(vec2(1.0),sc);
  vec4 b=texture(burnTex,sc);
  t=max(t,0.65*(b.rgb-burnDecay)*(1.0-b.a)*burnOn*min2(ins));
  t=rasterize(sc,t+add);
  float g=grey(t);
  vec3 ink=mix(fontColor,t*fontColor/max(g,0.0001),chroma);
  vec3 f=mix(bgColor,ink,g)*(1.0+(n0.g-0.5)*flicker);
  f=mix(f,fr.rgb,fr.a);
  // the glass itself: drops catch the light at their rims, haze, flakes, lightning
  float rim=wet.z*(1.0-wet.z)*4.0;
  f=f*(1.0-rim*0.25)+rim*0.05+wet.z*0.02;
  // milky: light scatters in the mist, lifting the blacks and washing out the colour
  vec3 milk=vec3(grey(f))*0.55+mix(bgColor,fontColor,0.18)*0.6+0.06;
  f=mix(f,milk,fog*0.45)+misty(uv)*fog*0.06;
  f+=vec3(0.85,0.9,1.0)*snowAt(uv)*0.55;
  f+=vec3(0.75,0.82,1.0)*wxFlash*(0.25+0.35*fr.a);
  o=vec4(clamp(f,0.0,1.0),1.0);
}`,
  };

  /* ══ GL PLUMBING ══ */
  function compile(name) {
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + SRC[name]));
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = { loc: gl.getUniformLocation(p, a.name), type: a.type }; }
    return { p, u };
  }
  function makeTex(w, h, data, wrap) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data || null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap || gl.CLAMP_TO_EDGE);
    return t;
  }
  function target(name, w, h) {
    if (fbo[name]) { gl.deleteTexture(fbo[name].t); gl.deleteFramebuffer(fbo[name].f); }
    const t = makeTex(w, h), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    fbo[name] = { t, f, w, h };
  }
  function pass(name, out, uniforms) {
    const { p, u } = prog[name];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.f : null);
    gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
    let unit = 0;
    const all = { curvature: curvature(), frameSize: frameSize(), flip: out ? 1 : -1, ...uniforms };
    for (const key in all) {
      const x = u[key], v = all[key];
      if (!x) continue;
      if (x.type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(x.loc, unit++); }
      else if (x.type === gl.INT) gl.uniform1i(x.loc, v);
      else if (x.type === gl.FLOAT_VEC2) gl.uniform2fv(x.loc, v);
      else if (x.type === gl.FLOAT_VEC3) gl.uniform3fv(x.loc, v);
      else gl.uniform1f(x.loc, v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* R,G: slow drifting blobs (flicker, h-sync) · B,A: fine grain (jitter, static).
     Matches the mean and spread of cool-retro-term's noise texture, generated here. */
  function noiseData(n) {
    const out = new Uint8Array(n * n * 4);
    const channel = (c, cells, mean, dev) => {
      const g = Float32Array.from({ length: cells * cells }, Math.random), v = new Float32Array(n * n);
      const sm = (t) => t * t * (3 - 2 * t);
      let m = 0, d = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = x / n * cells, fy = y / n * cells, x0 = fx | 0, y0 = fy | 0, x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
        const tx = sm(fx - x0), ty = sm(fy - y0);
        const a = g[y0 * cells + x0] * (1 - tx) + g[y0 * cells + x1] * tx, b = g[y1 * cells + x0] * (1 - tx) + g[y1 * cells + x1] * tx;
        m += v[y * n + x] = a * (1 - ty) + b * ty;
      }
      m /= n * n;
      for (const q of v) d += (q - m) * (q - m);
      d = Math.sqrt(d / (n * n));
      v.forEach((q, i) => { out[i * 4 + c] = clamp((q - m) / d * dev + mean, 0, 255); });
    };
    channel(0, 16, 126, 28); channel(1, 16, 126, 30); channel(2, 256, 147, 34); channel(3, 256, 147, 34);
    return out;
  }

  function initGL() {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('webgl2 unavailable');
    prog = {}; tex = {}; fbo = {};
    for (const name in SRC) prog[name] = compile(name);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    tex.noise = makeTex(512, 512, noiseData(512), gl.REPEAT);
  }

  /** (re)allocate everything that depends on the window or the preset */
  function sizeGL() {
    if (!gl) return;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    text.width = comp.width = vw; text.height = comp.height = vh;
    tc.fillStyle = cc.fillStyle = (ink || (ink = palette())).bg;
    tc.fillRect(0, 0, vw, vh); cc.fillRect(0, 0, vw, vh);
    if (tex.src) gl.deleteTexture(tex.src);
    tex.src = makeTex(vw, vh);
    target('burnA', vw, vh); target('burnB', vw, vh);
    const bw = Math.max(1, vw >> 2), bh = Math.max(1, vh >> 2);
    target('half', Math.max(1, vw >> 1), Math.max(1, vh >> 1)); target('quarter', bw, bh);
    target('blurA', bw, bh); target('blurB', bw, bh);
    target('frame', canvas.width, canvas.height); target('stat', canvas.width, canvas.height);
    paper.alloc();
    const p = P();
    pass('frame', fbo.frame, { frameColor: colours().frame, radius: radius(), ambient: p.ambientLight, shine: p.shine * 0.5, view: [W, H] });
    rowSig = []; imgSig = ''; lastBurn = 0;
    renderStatic(); fresh = true;
  }

  let lastBurn = 0, fresh = false, lastDraw = 0;
  const fade = () => 1 / lint(MIN_FADE, MAX_FADE, P().burnIn);

  function upload() {
    gl.bindTexture(gl.TEXTURE_2D, tex.src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, comp);
    const now = performance.now() / 1000;
    pass('burn', fbo.burnB, { txt: tex.src, acc: fbo.burnA.t, decay: clamp((now - lastBurn) * fade(), 0, 1) });
    [fbo.burnA, fbo.burnB] = [fbo.burnB, fbo.burnA];
    lastBurn = now;
    pass('copy', fbo.half, { src: tex.src });            // shrink in two steps so the glow has no stripes
    pass('copy', fbo.quarter, { src: fbo.half.t });
    const step = BLOOM_PX / k / 4 / 5;                   // css px → quarter-res texels per gaussian tap
    pass('blur', fbo.blurA, { src: fbo.quarter.t, dir: [step / fbo.blurA.w, 0], alphaIn: 0 });
    pass('blur', fbo.blurB, { src: fbo.blurA.t, dir: [0, step / fbo.blurA.h], alphaIn: 1 });
    renderStatic(); fresh = true;
  }
  function renderStatic() {
    const p = P();
    pass('stat', fbo.stat, { src: tex.src, bloomTex: fbo.blurB.t, vres: [vw, vh], density: k * dpr,
      rgbShift: p.rgbShift * 4 / W * 0.75, bloom: p.bloom * 2.5, shine: p.shine * 0.5, brightness: lint(0.5, 1.5, p.brightness) });
  }

  /* ══ E-INK ══ the panel's behaviour lives in eink.js; it borrows this renderer's plumbing */
  const paper = EINK.create({
    get gl() { return gl; }, get fbo() { return fbo; }, get tex() { return tex; }, comp, pass, target,
    preset: P, size: () => ({ vw, vh, cw: canvas.width, ch: canvas.height }), still: () => reduced.matches,
  });
  /** ask for a full refresh on the next update (page turns) */
  function flash() { if (on && P().eink) { paper.flash(); dirty = true; } }

  function draw(ts) {
    if (!on) return;
    requestAnimationFrame(draw);
    if (!gl || gl.isContextLost() || !fbo.stat) return;
    if (P().eink) {                                      // bistable: only repaint while a refresh is running
      if (!fresh && !paper.busy) return;
      fresh = false; lastDraw = ts;
      paper.draw();
      return;
    }
    const still = reduced.matches;                       // no flicker, wobble or crawl: repaint on change only
    if (!fresh && (still || ts - lastDraw < 1000 / FPS - 4)) return;
    fresh = false; lastDraw = ts;
    const p = P(), c = colours(), now = performance.now() / 1000, d = k * dpr;
    const every = Math.max(1, Math.ceil(2.99 / d));      // a scanline needs ~3 device px to be visible
    const x = Math.min(1, Math.max(0, (d * every - 2) / 2));
    pass('dyn', null, {
      noiseTex: tex.noise, screenTex: fbo.stat.t, burnTex: fbo.burnA.t, frameTex: fbo.frame.t,
      fontColor: c.font, bgColor: c.bg, vres: [vw, vh], rasterRes: [vw / every, vh / every], noiseScale: [W / 512, H / 512],
      raster: p.raster, rasterOn: x * x * (3 - 2 * x), time: still ? 1 : now % 4096, chroma: p.chroma, bloom: p.bloom * 2.5,
      burnDecay: clamp((now - lastBurn) * fade(), 0, 1), burnOn: still || !p.burnIn ? 0 : 1,
      staticNoise: p.noise, glowLine: still ? 0 : p.glowingLine * 0.2, jitter: still ? 0 : p.jitter,
      hsync: still ? 0 : p.horizontalSync, flicker: still ? 0 : p.flickering,
      ...WEATHER.uniforms(now, still, W, H),
    });
  }

  /* ══ SWITCHES ══ */
  const domDot = DITHER.dot;
  function apply() {
    if (on && !gl && !broken) {
      try { initGL(); } catch (e) { console.error('crt', e); broken = true; gl = null; }
    }
    if (on && broken) { on = false; say('CRT mode needs WebGL 2 — showing the flat screen'); }
    document.documentElement.classList.toggle('crt-on', on);
    ink = null;
    if (!on) { DITHER.dot = domDot; canvas.style.cursor = ''; }
    setTheme(themeIdx);                                  // the CRT feeds on neutral greys; see [data-theme="crt"]
    fit(); dirty = true;
    if (on) requestAnimationFrame(draw);
  }
  function toggle() {
    on = !on;
    const want = on;
    apply();
    if (on === want) { save('lifeos.crt', on ? '1' : '0'); say(on ? `CRT on · ${P().name}` : 'CRT off'); }
  }
  function next(dir) {
    preset = (preset + dir + CRT_PRESETS.length) % CRT_PRESETS.length;
    save('lifeos.crt.preset', P().name);
    fit(); say('CRT: ' + P().name); dirty = true;
  }
  function zoomBy(n) {
    zoomStep = clamp(zoomStep + n, -4, 8);
    save('lifeos.crt.zoom', zoomStep);
    fit(); say('CRT text size ' + (zoomStep > 0 ? '+' : '') + zoomStep);
  }

  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { gl = null; if (on) { try { initGL(); fit(); dirty = true; } catch (e) { broken = true; apply(); } } });

  /** the pixel font has to be in before the first frame, or it would be drawn in the fallback */
  async function start() {
    await Promise.race([document.fonts.load(`${VH}px LifeCRT`, 'A█').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    fits.clear();
    apply();
  }

  return { get on() { return on; }, get name() { return P().name; }, get zoom() { return zoomStep; }, metrics, bend, sync, toggle, next, zoomBy, start, flash };
})();
